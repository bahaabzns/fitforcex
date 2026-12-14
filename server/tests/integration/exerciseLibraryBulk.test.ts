import { createId } from '@paralleldrive/cuid2';
import { request, createTestUser, createTestWorkspace, makeAuthCookie } from '../helpers/testServer';
import { testPrisma } from '../helpers/testDb';
import { DEFAULT_PERMISSIONS } from '../../src/lib/defaultPermissions';
import * as storage from '../../src/lib/storage';

const BASE = '/api/training/exercise-library';

async function createExercise(workspaceId: string, name_en: string, extra: { video_path?: string } = {}) {
    return testPrisma.exercise_library.create({ data: { id: createId(), workspace_id: workspaceId, name_en, ...extra } });
}

async function createPlanUsing(workspaceId: string, exerciseIds: string[]) {
    const client = await testPrisma.clients.create({
        data: { id: createId(), client_code: Math.floor(Math.random() * 90000) + 10000, fname: 'T', lname: 'C', email: `c-${createId()}@test.com`, workspace_id: workspaceId },
    });
    const plan = await testPrisma.training_plans.create({ data: { id: createId(), workspace_id: workspaceId, client_id: client.id, name: 'Plan' } });
    const day = await testPrisma.training_days.create({ data: { id: createId(), plan_id: plan.id, name: 'Day 1', day_order: 1 } });
    for (const [index, exerciseId] of exerciseIds.entries()) {
        await testPrisma.training_exercises.create({ data: { id: createId(), day_id: day.id, name: 'Entry', exercise_order: index + 1, exercise_library_id: exerciseId } });
    }
}

describe('Exercise library — bulk actions', () => {
    let workspaceId: string;
    let otherWorkspaceId: string;
    let cookie: string;

    beforeEach(async () => {
        const user = await createTestUser();
        workspaceId = (await createTestWorkspace(user.id)).id;
        cookie = await makeAuthCookie(user.id, workspaceId, 'owner');
        const other = await createTestUser();
        otherWorkspaceId = (await createTestWorkspace(other.id)).id;
    });

    afterEach(() => jest.restoreAllMocks());

    const bulkUpdate = (body: object, withCookie = cookie) => request.put(`${BASE}/bulk-update`).set('Cookie', withCookie).send(body);
    const bulkDelete = (body: object, withCookie = cookie) => request.delete(BASE).set('Cookie', withCookie).send(body);
    const usage = (body: object, withCookie = cookie) => request.post(`${BASE}/bulk-usage`).set('Cookie', withCookie).send(body);

    test('returns 401 when unauthenticated', async () => {
        expect((await request.put(`${BASE}/bulk-update`).send({})).status).toBe(401);
        expect((await request.delete(BASE).send({})).status).toBe(401);
        expect((await request.post(`${BASE}/bulk-usage`).send({})).status).toBe(401);
    });

    test('a viewer (read-only) is denied every bulk action', async () => {
        const member = await createTestUser();
        const viewer = await makeAuthCookie(member.id, workspaceId, 'viewer', DEFAULT_PERMISSIONS.viewer);
        const exercise = await createExercise(workspaceId, 'Squat');

        expect((await bulkUpdate({ ids: [exercise.id], equipment: '' }, viewer)).status).toBe(403);
        expect((await bulkDelete({ ids: [exercise.id] }, viewer)).status).toBe(403);
        expect((await usage({ ids: [exercise.id] }, viewer)).status).toBe(403);
        expect(await testPrisma.exercise_library.count({ where: { id: exercise.id } })).toBe(1);
    });

    test('sets the muscle group on the selected exercises only', async () => {
        await testPrisma.exercise_muscle_groups.create({ data: { id: createId(), workspace_id: workspaceId, name_en: 'quads' } });
        const a = await createExercise(workspaceId, 'A');
        const keep = await createExercise(workspaceId, 'Keep');

        const res = await bulkUpdate({ ids: [a.id], muscle_group: 'quads' });

        expect(res.body).toEqual({ updated: 1 });
        expect((await testPrisma.exercise_library.findUnique({ where: { id: a.id } }))?.muscle_group).toBe('quads');
        expect((await testPrisma.exercise_library.findUnique({ where: { id: keep.id } }))?.muscle_group).toBeNull();
    });

    test('sets tracking type and metrics together, replacing the old ones', async () => {
        const a = await createExercise(workspaceId, 'A');
        await testPrisma.exercise_library.update({ where: { id: a.id }, data: { tracked_metrics: ['tempo'] } });

        const res = await bulkUpdate({ ids: [a.id], tracking_type: 'time_based', tracked_metrics: ['duration_seconds', 'distance_km'] });

        expect(res.status).toBe(200);
        const saved = await testPrisma.exercise_library.findUnique({ where: { id: a.id } });
        expect(saved?.tracking_type).toBe('time_based');
        expect(saved?.tracked_metrics).toEqual(['duration_seconds', 'distance_km']);
    });

    test('rejects metrics from the other tracking type, or sent without one', async () => {
        const a = await createExercise(workspaceId, 'A');
        expect((await bulkUpdate({ ids: [a.id], tracking_type: 'time_based', tracked_metrics: ['tempo'] })).status).toBe(400);
        expect((await bulkUpdate({ ids: [a.id], tracking_type: 'nope' })).status).toBe(400);
        expect((await bulkUpdate({ ids: [a.id], tracked_metrics: ['tempo'] })).status).toBe(400);
        expect((await testPrisma.exercise_library.findUnique({ where: { id: a.id } }))?.tracking_type).toBe('sets_reps');
    });

    test('returns 400 for an unknown target value or an empty request', async () => {
        const a = await createExercise(workspaceId, 'A');
        expect((await bulkUpdate({ ids: [a.id], equipment: 'nope' })).status).toBe(400);
        expect((await bulkUpdate({ ids: [a.id] })).status).toBe(400);
        expect((await bulkDelete({ ids: [] })).status).toBe(400);
    });

    test('returns 404 and writes nothing when any id belongs to another workspace', async () => {
        const mine = await createExercise(workspaceId, 'Mine');
        const theirs = await createExercise(otherWorkspaceId, 'Theirs');
        const ids = [mine.id, theirs.id];

        expect((await bulkUpdate({ ids, equipment: '' })).status).toBe(404);
        expect((await usage({ ids })).status).toBe(404);
        expect((await bulkDelete({ ids })).status).toBe(404);
        expect(await testPrisma.exercise_library.count({ where: { id: { in: ids } } })).toBe(2);
    });

    test('reports plan usage, and deleting keeps the plan entry but unlinks it', async () => {
        const used = await createExercise(workspaceId, 'Used');
        const unused = await createExercise(workspaceId, 'Unused');
        await createPlanUsing(workspaceId, [used.id]);

        expect((await usage({ ids: [used.id, unused.id] })).body).toEqual({ plan_entries: 1, plans: 1, alternatives: 0 });

        expect((await bulkDelete({ ids: [used.id, unused.id] })).body).toEqual({ deleted: 2 });
        const entries = await testPrisma.training_exercises.findMany({ where: { training_days: { training_plans: { workspace_id: workspaceId } } } });
        expect(entries).toHaveLength(1);
        expect(entries[0].exercise_library_id).toBeNull();
    });

    test('keeps a media file that another workspace still uses', async () => {
        const deleteFile = jest.spyOn(storage, 'deleteFile').mockResolvedValue();
        const mine = await createExercise(workspaceId, 'Shared', { video_path: 'videos/shared.mp4' });
        const own = await createExercise(workspaceId, 'Own', { video_path: 'videos/own.mp4' });
        await createExercise(otherWorkspaceId, 'Shared', { video_path: 'videos/shared.mp4' });

        await bulkDelete({ ids: [mine.id, own.id] });
        // Cleanup runs after the response.
        await new Promise((resolve) => setTimeout(resolve, 200));

        expect(deleteFile.mock.calls.map(([key]) => key)).toEqual(['videos/own.mp4']);
    });
});
