import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../lib/prisma';
import { deleteUnreferencedMedia, parseTrackedMetrics } from './training.service';
import { EXERCISE_CATEGORIES, ExerciseCategory } from '../../config/exerciseTrackingTypes';

// Bulk actions on the coach's exercise library (training/exercises page: select rows →
// change muscle group / equipment / tracking / delete). Everything is scoped to req.user.workspaceId,
// and the whole id list is checked up front: if any id isn't one of this workspace's
// exercises the request fails as a whole (404) and nothing is written.

const BULK_MAX_IDS = 5000;
const NAME_MAX_LENGTH = 100;

class BulkError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

function parseIds(body: unknown): string[] {
    const { ids } = (body ?? {}) as { ids?: unknown };
    if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== 'string' || !id)) {
        throw new BulkError(400, 'ids must be a non-empty list of exercise ids');
    }
    const unique = [...new Set(ids as string[])];
    if (unique.length > BULK_MAX_IDS) throw new BulkError(400, `At most ${BULK_MAX_IDS} exercises per request`);
    return unique;
}

async function assertAllInWorkspace(workspaceId: string, ids: string[]): Promise<void> {
    const found = await prisma.exercise_library.count({ where: { workspace_id: workspaceId, id: { in: ids } } });
    if (found !== ids.length) throw new BulkError(404, 'Exercise not found');
}

// '' / null clears the field; otherwise it must be one of this workspace's own entries,
// so a bulk move can never create the orphan strings a typo would.
async function parseTarget(
    value: unknown,
    label: string,
    exists: (name: string) => Promise<unknown>,
): Promise<string | null> {
    if (value === null || value === '') return null;
    if (typeof value !== 'string' || value.length > NAME_MAX_LENGTH) throw new BulkError(400, `Invalid ${label}`);
    if (!(await exists(value))) throw new BulkError(400, `${label} not found`);
    return value;
}

function handle(action: (req: Request, res: Response) => Promise<void>) {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            await action(req, res);
        } catch (err) {
            if (err instanceof BulkError) return void res.status(err.status).json({ error: err.message });
            next(err);
        }
    };
}

export const bulkUpdateExercises = handle(async (req, res) => {
    const workspaceId = req.user!.workspaceId as string;
    const ids = parseIds(req.body);
    const body = req.body as { muscle_group?: unknown; equipment?: unknown; tracking_type?: unknown; tracked_metrics?: unknown };
    const data: { muscle_group?: string | null; equipment?: string | null; tracking_type?: ExerciseCategory; tracked_metrics?: string[] } = {};

    if (body.muscle_group !== undefined) {
        data.muscle_group = await parseTarget(body.muscle_group, 'Muscle group', (name) =>
            prisma.exercise_muscle_groups.findFirst({ where: { workspace_id: workspaceId, name_en: name }, select: { id: true } }));
    }
    if (body.equipment !== undefined) {
        data.equipment = await parseTarget(body.equipment, 'Equipment', (name) =>
            prisma.exercise_equipments.findFirst({ where: { workspace_id: workspaceId, name_en: name }, select: { id: true } }));
    }
    // Metrics only mean something within a category, so the two are always written together.
    if (body.tracking_type !== undefined) {
        const category = body.tracking_type as ExerciseCategory;
        if (!EXERCISE_CATEGORIES.includes(category)) throw new BulkError(400, 'Invalid tracking type');
        const metrics = parseTrackedMetrics(body.tracked_metrics, category);
        if (metrics === null) throw new BulkError(400, 'Invalid tracked metric for this tracking type');
        data.tracking_type = category;
        data.tracked_metrics = metrics;
    } else if (body.tracked_metrics !== undefined) {
        throw new BulkError(400, 'tracked_metrics needs a tracking_type');
    }
    if (Object.keys(data).length === 0) throw new BulkError(400, 'Nothing to update: send muscle_group, equipment or tracking_type');

    await assertAllInWorkspace(workspaceId, ids);
    const result = await prisma.exercise_library.updateMany({
        where: { workspace_id: workspaceId, id: { in: ids } },
        data: { ...data, updated_at: new Date() },
    });
    res.json({ updated: result.count });
});

// How much of the coach's training plans use these exercises. Deleting one unlinks it from
// plan entries (video/image/instructions disappear) and removes it as an alternative, so
// the UI shows this before asking to confirm.
export const getExercisesUsage = handle(async (req, res) => {
    const workspaceId = req.user!.workspaceId as string;
    const ids = parseIds(req.body);
    await assertAllInWorkspace(workspaceId, ids);

    const [entries] = await prisma.$queryRaw<Array<{ plan_entries: number; plans: number }>>`
        SELECT count(*)::int AS plan_entries, count(DISTINCT tp.id)::int AS plans
        FROM training_exercises te
        JOIN training_days td  ON td.id = te.day_id
        JOIN training_plans tp ON tp.id = td.plan_id
        WHERE te.exercise_library_id = ANY(${ids}::text[]) AND tp.workspace_id = ${workspaceId}
    `;
    const alternatives = await prisma.training_exercise_alternatives.count({ where: { exercise_library_id: { in: ids } } });
    res.json({ plan_entries: entries.plan_entries, plans: entries.plans, alternatives });
});

export const bulkDeleteExercises = handle(async (req, res) => {
    const workspaceId = req.user!.workspaceId as string;
    const ids = parseIds(req.body);
    const where = { workspace_id: workspaceId, id: { in: ids } };

    const deleted = await prisma.$transaction(async (tx) => {
        const rows = await tx.exercise_library.findMany({ where, select: { video_path: true, thumbnail_path: true } });
        if (rows.length !== ids.length) throw new BulkError(404, 'Exercise not found');
        await tx.exercise_library.deleteMany({ where });
        return rows;
    });

    // After the commit, so the reference check no longer sees the deleted rows.
    deleteUnreferencedMedia(deleted.flatMap((row) => [row.video_path, row.thumbnail_path]))
        .catch((err) => console.error('Exercise media cleanup failed:', err));
    res.json({ deleted: deleted.length });
});
