import path from 'path';
import { Request, Response, NextFunction } from 'express';
import { makeMemoryUploader, putBuffer, toPublicUrl, deleteFile } from '../../lib/storage';
import { prisma } from '../../lib/prisma';
import { compressImage, compressVideo, MEDIA_TARGET_BYTES } from '../../lib/mediaCompression';
import { serializePlanRow } from '../../lib/planEngine';
import pool from '../../db';
import { CATEGORY_CONFIG, ExerciseCategory } from '../../config/exerciseTrackingTypes';

export type FileBag = { [fieldname: string]: Express.MulterS3.File[] };

type Row = Record<string, unknown>;

// Sent as one or more repeated `tracked_metrics` multipart fields — multer
// gives a single string when the client sent one value, an array when it
// sent more than one, and undefined when it sent none. Validated against the
// category's own checklist so a coach can never save a metric that doesn't
// belong to their exercise's category (e.g. "incline" on a Sets & Reps lift).
export function parseTrackedMetrics(raw: unknown, category: ExerciseCategory): string[] | null {
    const values = Array.isArray(raw) ? raw : raw !== undefined && raw !== null && raw !== '' ? [raw] : [];
    const selectable = CATEGORY_CONFIG[category].selectableMetrics as string[];
    if (!values.every((v) => typeof v === 'string' && selectable.includes(v))) return null;
    return values as string[];
}

/**
 * Deletes exercise media from storage, but only files no exercise row still points at.
 * Default libraries are cloned into each workspace with the SAME storage keys, so
 * removing one coach's copy must not remove the file everyone else is showing.
 */
export async function deleteUnreferencedMedia(keys: Array<string | null | undefined>): Promise<void> {
    // Absolute URLs are external/seeded media, not files we own.
    const candidates = [...new Set(keys.filter((key): key is string => !!key && !/^https?:\/\//.test(key)))];
    if (!candidates.length) return;

    const query = {
        where: { OR: [{ video_path: { in: candidates } }, { thumbnail_path: { in: candidates } }] },
        select: { video_path: true, thumbnail_path: true },
    };
    const [coachRows, masterRows] = await Promise.all([
        prisma.exercise_library.findMany(query),
        prisma.master_exercise_library.findMany(query),
    ]);
    const referenced = new Set([...coachRows, ...masterRows].flatMap((row) => [row.video_path, row.thumbnail_path]));

    await Promise.allSettled(candidates.filter((key) => !referenced.has(key)).map((key) => deleteFile(key)));
}

/**
 * Fetches a training plan with its full days -> exercises -> sets(+alternatives)
 * tree, scoped to a workspace. Shared by the JSON plan-detail endpoint and the
 * PDF export controller so both always render the exact same data — extracted
 * out of training.controller.ts's getPlan rather than duplicated.
 */
export async function fetchFullTrainingPlan(planId: string, workspaceId: string) {
    const planResult = await pool.query(
        'SELECT * FROM training_plans WHERE id = $1 AND workspace_id = $2',
        [planId, workspaceId]
    );
    if (!planResult.rows.length) return null;

    const plan = planResult.rows[0] as Row;

    const daysResult = await pool.query(
        'SELECT * FROM training_days WHERE plan_id = $1 ORDER BY day_order ASC',
        [plan.id]
    );

    const days = await Promise.all((daysResult.rows as Row[]).map(async (day) => {
        const exercisesResult = await pool.query(
            `SELECT te.*,
                    el.thumbnail_path, el.video_path, el.youtube_url, el.muscle_group, emg.name_ar AS muscle_group_ar,
                    el.instructions_en AS instructions, el.instructions_ar,
                    el.name_en AS library_name_en, el.name_ar AS library_name_ar,
                    el.tracking_type, el.tracked_metrics, ee.name_ar AS equipment_ar
             FROM training_exercises te
             LEFT JOIN exercise_library el ON el.id = te.exercise_library_id
             LEFT JOIN exercise_muscle_groups emg ON emg.workspace_id = $2 AND emg.name_en = el.muscle_group
             LEFT JOIN exercise_equipments ee ON ee.workspace_id = $2 AND ee.name_en = te.equipment
             WHERE te.day_id = $1 ORDER BY te.exercise_order ASC`,
            [day.id, workspaceId]
        );

        const exercises = await Promise.all((exercisesResult.rows as Row[]).map(async (exercise) => {
            const [setsResult, alternativesResult] = await Promise.all([
                pool.query('SELECT * FROM training_sets WHERE exercise_id = $1 ORDER BY set_order ASC', [exercise.id]),
                pool.query(
                    `SELECT tea.*, el.name_en AS name, el.name_ar, el.muscle_group, emg.name_ar AS muscle_group_ar,
                            el.equipment, ee.name_ar AS equipment_ar, el.thumbnail_path, el.youtube_url, el.video_path
                     FROM training_exercise_alternatives tea
                     JOIN exercise_library el ON el.id = tea.exercise_library_id
                     LEFT JOIN exercise_muscle_groups emg ON emg.workspace_id = $2 AND emg.name_en = el.muscle_group
                     LEFT JOIN exercise_equipments ee ON ee.workspace_id = $2 AND ee.name_en = el.equipment
                     WHERE tea.exercise_id = $1 ORDER BY tea.alt_order ASC`,
                    [exercise.id, workspaceId]
                ),
            ]);

            return {
                ...exercise,
                thumbnail_path: toPublicUrl(exercise.thumbnail_path as string | null),
                video_path:     toPublicUrl(exercise.video_path as string | null),
                sets:           setsResult.rows,
                alternatives:   (alternativesResult.rows as Row[]).map((alt) => ({
                    ...alt,
                    thumbnail_path: toPublicUrl(alt.thumbnail_path as string | null),
                    video_path:     toPublicUrl(alt.video_path as string | null),
                })),
            };
        }));

        return { ...day, exercises };
    }));

    return { ...serializePlanRow(plan), days, day_count: days.length };
}

const EXERCISE_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

export const upload = makeMemoryUploader({
    maxSize:    EXERCISE_UPLOAD_MAX_BYTES,
    fileFilter: (_req: Express.Request, file: Express.Multer.File, cb: import('multer').FileFilterCallback) => {
        if (file.fieldname === 'video') {
            if (!file.mimetype.startsWith('video/')) return cb(new Error('Video must be a video file'));
            return cb(null, true);
        }
        if (file.fieldname === 'thumbnail') {
            if (!file.mimetype.startsWith('image/')) return cb(new Error('Thumbnail must be an image file'));
            return cb(null, true);
        }
        cb(null, true);
    },
});

const EXERCISE_MEDIA_FOLDERS: Record<string, string> = {
    video:     'exercise-library/videos',
    thumbnail: 'exercise-library/thumbnails',
};

// Runs after `upload`: shrinks anything over 5MB (WhatsApp-style), stores the
// result, and sets `file.key` so controllers read it exactly as before.
export async function processExerciseMedia(req: Request, _res: Response, next: NextFunction) {
    try {
        const files = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
        for (const [fieldname, folder] of Object.entries(EXERCISE_MEDIA_FOLDERS)) {
            const file = files[fieldname]?.[0];
            if (!file) continue;

            let { buffer, mimetype } = file;
            let ext = path.extname(file.originalname || '').toLowerCase();

            if (buffer.length > MEDIA_TARGET_BYTES) {
                const compressed = fieldname === 'video'
                    ? await compressVideo(buffer, ext)
                    : await compressImage(buffer, mimetype);
                if (!compressed) {
                    throw Object.assign(new Error(`Could not reduce the ${fieldname} below 5MB — try a shorter or lower-resolution file`), { status: 413 });
                }
                ({ buffer, mimetype, ext } = compressed);
            }

            const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
            (file as Express.MulterS3.File).key = await putBuffer(folder, filename, buffer, mimetype);
        }
        next();
    } catch (err) { next(err); }
}
