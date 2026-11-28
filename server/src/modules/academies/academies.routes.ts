import { Router } from 'express';
import authMiddleware from '../../middleware/auth';
import * as controller from './academies.controller';

const router = Router();

/**
 * @openapi
 * /academies/{slug}:
 *   get:
 *     summary: Public theme of an active academy (name, logos, accent colour)
 *     tags: [Academies]
 *     security: []
 *     parameters:
 *       - { in: path, name: slug, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Academy theme }
 *       404: { description: No active academy with this slug (also while the feature is switched off) }
 */
router.get('/:slug', controller.getPublicAcademy);

/**
 * @openapi
 * /academies/{slug}/join:
 *   post:
 *     summary: Create a new workspace attributed to the academy, for the signed-in coach
 *     tags: [Academies]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: slug, required: true, schema: { type: string } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               workspaceName: { type: string }
 *     responses:
 *       201: { description: Workspace created (Free plan); switch to it with /auth/switch-workspace }
 *       404: { description: Academy not found }
 */
/**
 * @openapi
 * /academies/{slug}/plans:
 *   get:
 *     summary: Plans the academy's page offers (the main site's plans, or the academy's own set)
 *     tags: [Academies]
 *     security: []
 *     parameters:
 *       - { in: path, name: slug, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Same shape as GET /plans }
 *       404: { description: Academy not found }
 */
router.get('/:slug/plans', controller.getAcademyPlans);

/**
 * @openapi
 * /academies/{slug}/landing:
 *   get:
 *     summary: Landing page content of an active academy (published config + theme; draft with a preview token)
 *     tags: [Academies]
 *     security: []
 *     parameters:
 *       - { in: path, name: slug, required: true, schema: { type: string } }
 *       - { in: query, name: preview, required: false, schema: { type: string } }
 *     responses:
 *       200: { description: "{ academy, landing, customised, preview }" }
 *       404: { description: No active academy with this slug }
 */
router.get('/:slug/landing', controller.getAcademyLanding);

/**
 * @openapi
 * /academies/{slug}/workspace:
 *   get:
 *     summary: The signed-in coach's workspace linked to this academy (null when none)
 *     tags: [Academies]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: slug, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: "{ workspace: { id, slug, name } | null }" }
 *       404: { description: Academy not found }
 */
router.get('/:slug/workspace', authMiddleware, controller.getMyAcademyWorkspace);

router.post('/:slug/join', authMiddleware, controller.joinAcademy);

export default router;
