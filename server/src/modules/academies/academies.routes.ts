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
router.post('/:slug/join', authMiddleware, controller.joinAcademy);

export default router;
