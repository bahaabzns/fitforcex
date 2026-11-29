import { CAPABILITIES, CAPABILITY_KEYS } from '../../lib/planCapabilities';
import { Router } from 'express';
import adminAuthMiddleware from '../../middleware/adminAuth';
import { loginLimiter } from '../../middleware/rateLimit';
import * as adminController from './admin.controller';
import * as libraryController from './defaultLibraries.controller';
import * as templateController from './adminFormTemplates.controller';
import * as tutorialsController from './tutorials.controller';
import * as conversionsController from './conversions.controller';
import * as upgradeFunnelController from './upgradeFunnel.controller';
import * as demoClientReportController from './demoClientReport.controller';
import * as followUpsController from './followUps.controller';
import * as academiesController from './adminAcademies.controller';
import * as academyLandingController from './adminAcademyLanding.controller';
import { LANDING_IMAGE_LIMITS } from '../../lib/landingConfig';
import * as academyFinanceController from './adminAcademyFinance.controller';
import multer from 'multer';
import { makeMemoryUploader } from '../../lib/storage';
import { BRANDING_LIMITS } from '../branding/branding.service';
import insightsAdminRouter from '../insights/insightsAdmin.routes';

const router = Router();

// The Insights System's admin surface (Insights inbox, Prompts, Roadmap) —
// mounted here rather than as its own top-level /api/admin/insights router so
// it goes through the exact same subdomain/auth gate as every other admin
// route without a second registration in app.ts.
router.use(insightsAdminRouter);

/**
 * @openapi
 * /admin/login:
 *   post:
 *     summary: Admin login (management subdomain only in production)
 *     tags: [Admin]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:    { type: string, format: email }
 *               password: { type: string }
 *     responses:
 *       200:
 *         description: Admin authenticated; cookie set
 *       401:
 *         description: Invalid credentials
 *
 * /admin/me:
 *   get:
 *     summary: Get the authenticated admin's profile
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Admin profile
 *
 * /admin/logout:
 *   post:
 *     summary: Log out of the admin panel
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Logged out
 */
router.post('/login',  loginLimiter, adminController.adminLogin);
router.get('/me',      adminAuthMiddleware, adminController.adminMe);
router.post('/logout', adminAuthMiddleware, adminController.adminLogout);

/**
 * @openapi
 * /admin/stats:
 *   get:
 *     summary: Get platform-wide aggregate statistics
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Platform stats
 *
 * /admin/users:
 *   get:
 *     summary: List all registered users
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Array of users
 *
 * /admin/users/{id}:
 *   get:
 *     summary: Get a user by ID
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: User details
 */
router.get('/stats',     adminAuthMiddleware, adminController.getStats);
router.get('/users',     adminAuthMiddleware, adminController.getUsers);
router.get('/users/:id', adminAuthMiddleware, adminController.getUserById);

/**
 * @openapi
 * /admin/workspaces:
 *   get:
 *     summary: List all workspaces
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Array of workspaces
 *
 * /admin/workspaces/{id}:
 *   get:
 *     summary: Get a workspace by ID
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Workspace details
 *
 * /admin/workspaces/{id}/subscription:
 *   put:
 *     summary: Override a workspace's subscription
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Subscription updated
 *
 * /admin/workspaces/{id}/restore:
 *   post:
 *     summary: Restore an archived workspace
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Workspace restored
 *
 * /admin/workspaces/{id}/archive:
 *   post:
 *     summary: Archive a workspace
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Workspace archived
 *
 * /admin/workspaces/{id}/resync-price:
 *   post:
 *     summary: Opt a workspace into its variation's current public price (no payment)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Locked price resynced
 *
 * /admin/workspaces/{id}/manual-payment:
 *   post:
 *     summary: Record a payment that happened outside the payment gateway and activate it immediately
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [planId, variationId]
 *             properties:
 *               planId:      { type: string }
 *               variationId: { type: string }
 *               amount:       { type: number }
 *               currency:     { type: string }
 *               durationDays: { type: integer }
 *               notes:        { type: string }
 *               startDate:    { type: string, format: date, description: "Backdate/schedule the subscription's effective start; defaults to now" }
 *     responses:
 *       201:
 *         description: Payment recorded and subscription activated
 *
 * /admin/workspaces/{id}/manual-addon:
 *   post:
 *     summary: Grant an add-on to a workspace outside the payment gateway and apply it immediately
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [addonId]
 *             properties:
 *               addonId:      { type: string }
 *               quantity:     { type: integer, description: "Units of this add-on to grant at once; defaults to 1" }
 *               amount:       { type: number, description: "Total price for all units; defaults to the add-on's catalog price × quantity" }
 *               currency:     { type: string }
 *               durationDays: { type: integer }
 *               notes:        { type: string }
 *     responses:
 *       201:
 *         description: Add-on recorded and applied
 */
router.get('/workspaces',                     adminAuthMiddleware, adminController.getWorkspaces);
router.get('/workspaces/:id',                 adminAuthMiddleware, adminController.getWorkspaceById);
router.put('/workspaces/:id/subscription',    adminAuthMiddleware, adminController.updateWorkspaceSubscription);
router.post('/workspaces/:id/manual-payment', adminAuthMiddleware, adminController.createManualPayment);
router.post('/workspaces/:id/manual-addon',   adminAuthMiddleware, adminController.createManualAddonPayment);
router.post('/workspaces/:id/resync-price',   adminAuthMiddleware, adminController.resyncSubscriptionPrice);
router.post('/workspaces/:id/restore',        adminAuthMiddleware, adminController.restoreWorkspace);
router.post('/workspaces/:id/archive',        adminAuthMiddleware, adminController.archiveWorkspace);

// ── Academies ────────────────────────────────────────────────────────────────────────────
// Memory upload: the branding image pipeline validates and re-encodes before anything is stored.
const academyLogoUpload = makeMemoryUploader({ maxSize: BRANDING_LIMITS.logoMaxBytes }).single('file');

/**
 * @openapi
 * /admin/academies:
 *   get:
 *     summary: List academies with their linked-workspace counts
 *     tags: [Admin]
 *   post:
 *     summary: Create an academy (slug is checked against workspaces, academies and reserved names)
 *     tags: [Admin]
 * /admin/academies/{id}:
 *   get:
 *     summary: One academy
 *     tags: [Admin]
 *   put:
 *     summary: Edit name, Arabic name and accent colour (the slug is permanent)
 *     tags: [Admin]
 * /admin/academies/{id}/logo:
 *   post:
 *     summary: Upload the academy logo (?variant=light or dark)
 *     tags: [Admin]
 *   delete:
 *     summary: Clear the academy logo (?variant=light or dark)
 *     tags: [Admin]
 * /admin/academies/{id}/archive:
 *   post:
 *     summary: Archive an academy (its page stops resolving; linked workspaces keep their attribution)
 *     tags: [Admin]
 * /admin/academies/{id}/restore:
 *   post:
 *     summary: Restore an archived academy
 *     tags: [Admin]
 */
router.get('/academies',              adminAuthMiddleware, academiesController.listAcademies);
router.post('/academies',             adminAuthMiddleware, academiesController.createAcademy);
router.get('/academies/:id',          adminAuthMiddleware, academiesController.getAcademy);
router.put('/academies/:id',          adminAuthMiddleware, academiesController.updateAcademy);
router.post('/academies/:id/logo',    adminAuthMiddleware, (req, res, next) => {
    academyLogoUpload(req, res, (err?: unknown) => {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ message: 'Image is too large — maximum 1 MB' });
            return;
        }
        if (err) { next(err); return; }
        academiesController.uploadAcademyLogo(req, res).catch(next);
    });
});
router.delete('/academies/:id/logo',  adminAuthMiddleware, academiesController.removeAcademyLogo);
/**
 * @openapi
 * /admin/academies/{id}/landing:
 *   get:
 *     summary: Landing page draft, publish state and what blocks publishing
 *   put:
 *     summary: Save the draft (body { baseVersion, config }); 409 when someone saved since baseVersion
 * /admin/academies/{id}/landing/publish:
 *   post:
 *     summary: Publish the draft; 422 with `problems` while a requirement (contact link, Arabic hero/SEO) is missing
 * /admin/academies/{id}/landing/reset:
 *   post:
 *     summary: Unpublish and clear the draft (the page shows the FitForce defaults again)
 * /admin/academies/{id}/landing/preview:
 *   post:
 *     summary: Short-lived token for rendering the draft on the public page
 * /admin/academies/{id}/landing/shots/{shotId}/{locale}:
 *   post:
 *     summary: Upload the academy's own screenshot of one landing screen (must match the screen's shape)
 *   delete:
 *     summary: Remove it (back to FitForce's)
 * /admin/academies/{id}/landing/shots:
 *   delete:
 *     summary: Remove every academy screenshot from the draft
 * /admin/academies/{id}/landing/images/{slot}:
 *   post:
 *     summary: Upload the hero or share image into the draft
 *   delete:
 *     summary: Remove the hero or share image from the draft
 */
const academyLandingImageUpload = makeMemoryUploader({ maxSize: LANDING_IMAGE_LIMITS.heroMaxBytes }).single('file');
router.get('/academies/:id/landing',           adminAuthMiddleware, academyLandingController.getAcademyLanding);
router.put('/academies/:id/landing',           adminAuthMiddleware, academyLandingController.saveAcademyLanding);
router.post('/academies/:id/landing/publish',  adminAuthMiddleware, academyLandingController.publishAcademyLanding);
router.post('/academies/:id/landing/reset',    adminAuthMiddleware, academyLandingController.resetAcademyLanding);
router.post('/academies/:id/landing/preview',  adminAuthMiddleware, academyLandingController.createAcademyLandingPreview);
router.delete('/academies/:id/landing/shots', adminAuthMiddleware, academyLandingController.clearAcademyShots);
router.delete('/academies/:id/landing/shots/:shotId/:locale', adminAuthMiddleware, academyLandingController.removeAcademyShot);
router.post('/academies/:id/landing/shots/:shotId/:locale', adminAuthMiddleware, (req, res, next) => {
    academyLandingImageUpload(req, res, (err?: unknown) => {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ message: 'Image is too large — maximum 3 MB' });
            return;
        }
        if (err) { next(err); return; }
        academyLandingController.uploadAcademyShot(req, res).catch(next);
    });
});
router.delete('/academies/:id/landing/images/:slot', adminAuthMiddleware, academyLandingController.removeAcademyLandingImage);
router.post('/academies/:id/landing/images/:slot', adminAuthMiddleware, (req, res, next) => {
    academyLandingImageUpload(req, res, (err?: unknown) => {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ message: 'Image is too large — maximum 3 MB' });
            return;
        }
        if (err) { next(err); return; }
        academyLandingController.uploadAcademyLandingImage(req, res).catch(next);
    });
});
router.post('/academies/:id/archive', adminAuthMiddleware, (req, res) => academiesController.setAcademyArchived(req, res, true));
router.post('/academies/:id/restore', adminAuthMiddleware, (req, res) => academiesController.setAcademyArchived(req, res, false));

// Plan assignment and commission (see lib/commission.ts, lib/planCatalog.ts).
/**
 * @openapi
 * /admin/academies/{id}/variations:
 *   put:
 *     summary: Replace the plan variations an academy in custom plans mode offers
 *     tags: [Admin]
 * /admin/academies/{id}/statements:
 *   get:
 *     summary: Month-by-month commission overview for an academy
 *     tags: [Admin]
 * /admin/academies/{id}/statements/{month}:
 *   get:
 *     summary: One month's commission statement (month looks like 2026-11)
 *     tags: [Admin]
 * /admin/academies/{id}/payouts:
 *   post:
 *     summary: Record a manual transfer to the academy against a statement month
 *     tags: [Admin]
 * /admin/academies/{id}/payouts/{payoutId}:
 *   delete:
 *     summary: Undo a payout recorded by mistake
 *     tags: [Admin]
 */
router.put('/academies/:id/variations',             adminAuthMiddleware, academyFinanceController.setAcademyVariations);
router.get('/academies/:id/statements',             adminAuthMiddleware, academyFinanceController.getStatementMonths);
router.get('/academies/:id/statements/:month',      adminAuthMiddleware, academyFinanceController.getMonthStatement);
router.post('/academies/:id/payouts',               adminAuthMiddleware, academyFinanceController.createPayout);
router.delete('/academies/:id/payouts/:payoutId',   adminAuthMiddleware, academyFinanceController.deletePayout);

/**
 * @openapi
 * /admin/plans:
 *   get:
 *     summary: List all subscription plans (admin)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Array of plans
 *   post:
 *     summary: Create a subscription plan
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       201:
 *         description: Plan created
 *
 * /admin/plans/{id}:
 *   put:
 *     summary: Update a subscription plan
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Plan updated
 *   delete:
 *     summary: Delete a subscription plan
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Plan deleted
 *
 * /admin/billing-discounts:
 *   get:
 *     summary: List billing discounts
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Array of billing discounts
 *   post:
 *     summary: Create a billing period (e.g. yearly, 12 months, 20% off)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [period_key, label]
 *             properties:
 *               period_key:       { type: string, description: "Unique lowercase key, 2-40 chars of a-z 0-9 _" }
 *               label:            { type: string }
 *               label_ar:         { type: string, nullable: true }
 *               save_label:       { type: string, nullable: true }
 *               save_label_ar:    { type: string, nullable: true }
 *               discount_percent: { type: integer, minimum: 0, maximum: 100, default: 0 }
 *               months:           { type: integer, minimum: 1, default: 1 }
 *               is_active:        { type: boolean, default: true }
 *     responses:
 *       201:
 *         description: Billing period created
 *       400:
 *         description: Invalid key, label, months or discount
 *       409:
 *         description: A period with this key already exists
 *
 * /admin/billing-discounts/{id}:
 *   put:
 *     summary: Update a billing discount
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Discount updated
 */
/**
 * @openapi
 * /admin/plan-capabilities:
 *   get:
 *     summary: Registry of feature capabilities a plan can unlock (drives the plan editor checkboxes)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Array of { key, label, description }
 */
router.get('/plan-capabilities',   adminAuthMiddleware, (_req, res) => {
    res.json(CAPABILITY_KEYS.map(key => ({ key, ...CAPABILITIES[key] })));
});
router.get('/plans',               adminAuthMiddleware, adminController.getPlans);
router.post('/plans',              adminAuthMiddleware, adminController.createPlan);
router.put('/plans/:id',           adminAuthMiddleware, adminController.updatePlan);
router.delete('/plans/:id',        adminAuthMiddleware, adminController.deletePlan);

router.get('/billing-discounts',       adminAuthMiddleware, adminController.getBillingDiscounts);
router.post('/billing-discounts',      adminAuthMiddleware, adminController.createBillingDiscount);
router.put('/billing-discounts/:id',   adminAuthMiddleware, adminController.updateBillingDiscount);

/**
 * @openapi
 * /admin/addons:
 *   get:
 *     summary: List all add-ons (catalog)
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Array of add-ons
 *   post:
 *     summary: Create an add-on
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       201:
 *         description: Add-on created
 *
 * /admin/addons/{id}:
 *   put:
 *     summary: Update an add-on
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Add-on updated
 *   delete:
 *     summary: Delete an add-on
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       204:
 *         description: Add-on deleted
 *
 * /admin/trial-settings:
 *   get:
 *     summary: Get the global trial toggle/duration
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Trial settings
 *   put:
 *     summary: Update the global trial toggle/duration
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Trial settings updated
 */
router.get('/addons',           adminAuthMiddleware, adminController.getAddons);
router.post('/addons',          adminAuthMiddleware, adminController.createAddon);
router.put('/addons/:id',       adminAuthMiddleware, adminController.updateAddon);
router.delete('/addons/:id',    adminAuthMiddleware, adminController.deleteAddon);

router.get('/trial-settings',   adminAuthMiddleware, adminController.getTrialSettings);
router.put('/trial-settings',   adminAuthMiddleware, adminController.updateTrialSettings);

/**
 * @openapi
 * /admin/payments/stats:
 *   get:
 *     summary: Get payment aggregate stats
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Payment statistics
 *
 * /admin/payments:
 *   get:
 *     summary: List all payment records
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Array of payments
 *
 * /admin/payments/{id}/mark-paid:
 *   post:
 *     summary: Manually mark a payment as paid
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Payment marked as paid
 *
 * /admin/payments/{id}/status:
 *   patch:
 *     summary: Update a payment status
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200:
 *         description: Status updated
 *
 * /admin/payments/{id}:
 *   put:
 *     summary: Correct a payment record's fields after the fact
 *     tags: [Admin]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               amount:             { type: number }
 *               currency:           { type: string }
 *               durationDays:       { type: integer }
 *               notes:              { type: string }
 *               planId:             { type: string }
 *               variationId:        { type: string, nullable: true }
 *               resyncSubscription: { type: boolean, description: "Also push the corrected values onto the workspace's live subscription" }
 *               startDate:          { type: string, format: date, description: "Backdate/schedule the resynced subscription's effective start; only used when resyncSubscription is true" }
 *     responses:
 *       200:
 *         description: Payment updated
 */
/**
 * @openapi
 * /admin/conversions:
 *   get:
 *     summary: Per-coach conversion funnel (first visit → trial → paid) with averages
 *     tags: [Admin]
 *     responses:
 *       200:
 *         description: Coaches on trial or paid, with first visit, sessions, days to trial/paid and first source (null = unknown)
 */
router.get('/conversions',                 adminAuthMiddleware, conversionsController.getConversions);

/**
 * @openapi
 * /admin/upgrade-funnel:
 *   get:
 *     summary: Upgrade button performance — shown, clicked, checkout started and paid per button
 *     tags: [Admin]
 *     parameters:
 *       - { in: query, name: days, schema: { type: integer, enum: [7, 30, 90, 0], default: 30 }, description: "Window in days; 0 = all time" }
 *     responses:
 *       200:
 *         description: Per-source funnel counts, click-to-paid percentage and totals
 */
router.get('/upgrade-funnel',              adminAuthMiddleware, upgradeFunnelController.getUpgradeFunnel);

/**
 * @openapi
 * /admin/demo-client-report:
 *   get:
 *     summary: Demo client funnel and signup to first real client rate, before vs after launch
 *     tags: [Admin]
 *     responses:
 *       200:
 *         description: Cohort rates, demo funnel steps and engagement comparison
 */
router.get('/demo-client-report',          adminAuthMiddleware, demoClientReportController.getDemoClientReport);

/**
 * @openapi
 * /admin/follow-ups:
 *   get:
 *     summary: Every coach (workspace owner) with WhatsApp number, status, days since signup and follow-up reminders
 *     tags: [Admin]
 *     parameters:
 *       - { in: query, name: includeArchived, schema: { type: boolean } }
 *     responses:
 *       200:
 *         description: Coaches plus the free plan client limit
 *
 * /admin/follow-ups/entries/{entryId}:
 *   patch:
 *     summary: Edit a recorded follow-up
 *     tags: [Admin]
 *     responses:
 *       200:
 *         description: Updated follow-up
 *   delete:
 *     summary: Remove a recorded follow-up (soft delete)
 *     tags: [Admin]
 *     responses:
 *       204:
 *         description: Removed
 *
 * /admin/follow-ups/{workspaceId}:
 *   get:
 *     summary: Follow-up history for one coach, newest first
 *     tags: [Admin]
 *     responses:
 *       200:
 *         description: Workspace summary and its follow-up entries
 *   post:
 *     summary: Record a follow-up (what was sent, the reply, optional next follow-up date)
 *     tags: [Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [sentNote]
 *             properties:
 *               sentNote: { type: string }
 *               replyNote: { type: string, nullable: true }
 *               followedUpAt: { type: string, description: "ISO date-time or YYYY-MM-DD; defaults to now" }
 *               nextFollowUpOn: { type: string, format: date, nullable: true }
 *     responses:
 *       201:
 *         description: Follow-up recorded
 */
// "entries" routes are declared before the /:workspaceId ones so the param never shadows them.
router.get('/follow-ups',                         adminAuthMiddleware, followUpsController.listFollowUpCoaches);
router.patch('/follow-ups/entries/:entryId',      adminAuthMiddleware, followUpsController.updateFollowUp);
router.delete('/follow-ups/entries/:entryId',     adminAuthMiddleware, followUpsController.deleteFollowUp);
router.get('/follow-ups/:workspaceId',            adminAuthMiddleware, followUpsController.getFollowUpHistory);
router.post('/follow-ups/:workspaceId',           adminAuthMiddleware, followUpsController.createFollowUp);

router.get('/payments/stats',              adminAuthMiddleware, adminController.getPaymentStats);
router.get('/payments',                    adminAuthMiddleware, adminController.getPayments);
router.post('/payments/:id/mark-paid',     adminAuthMiddleware, adminController.markPaymentPaid);
router.patch('/payments/:id/status',       adminAuthMiddleware, adminController.updatePaymentStatus);
router.put('/payments/:id',                adminAuthMiddleware, adminController.updatePayment);

/**
 * @openapi
 * /admin/libraries/{resource}:
 *   get:
 *     summary: "List Default Library records (resource: muscle-groups, equipment, exercises, food-categories, food-items)"
 *     tags: [Admin, DefaultLibraries]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: resource, required: true, schema: { type: string } }
 *       - { in: query, name: search, schema: { type: string } }
 *       - { in: query, name: limit, schema: { type: integer } }
 *       - { in: query, name: offset, schema: { type: integer } }
 *     responses:
 *       200: { description: "records and total count" }
 *   post:
 *     summary: Create a Default Library record
 *     tags: [Admin, DefaultLibraries]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: resource, required: true, schema: { type: string } }
 *     responses:
 *       201: { description: Record created }
 *
 * /admin/libraries/{resource}/import:
 *   post:
 *     summary: "Bulk-import Default Library records from a records array"
 *     tags: [Admin, DefaultLibraries]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: resource, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: "imported, skipped and errors summary" }
 *
 * /admin/libraries/{resource}/seed-workspace:
 *   post:
 *     summary: "Clone this resource's master rows into a chosen workspace (dedupes by name_en)"
 *     tags: [Admin, DefaultLibraries]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: resource, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [workspace_id]
 *             properties:
 *               workspace_id: { type: string }
 *     responses:
 *       200: { description: "seeded and skipped counts" }
 *       404: { description: Workspace not found }
 *
 * /admin/libraries/{resource}/{id}:
 *   put:
 *     summary: Update a Default Library record
 *     tags: [Admin, DefaultLibraries]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: resource, required: true, schema: { type: string } }
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Record updated }
 *   delete:
 *     summary: Delete a Default Library record
 *     tags: [Admin, DefaultLibraries]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: resource, required: true, schema: { type: string } }
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       204: { description: Record deleted }
 */
// Specific (/import, /seed-workspace) before parameterized (/:id) so they are not shadowed.
router.get('/libraries/:resource',                  adminAuthMiddleware, libraryController.listRecords);
router.post('/libraries/:resource',                 adminAuthMiddleware, libraryController.createRecord);
router.post('/libraries/:resource/import',          adminAuthMiddleware, libraryController.importRecords);
router.post('/libraries/:resource/seed-workspace',  adminAuthMiddleware, libraryController.seedWorkspace);
router.put('/libraries/:resource/:id',              adminAuthMiddleware, libraryController.updateRecord);
router.delete('/libraries/:resource/:id',           adminAuthMiddleware, libraryController.deleteRecord);

/**
 * @openapi
 * /admin/forms-templates:
 *   get:
 *     summary: List all Master Form Templates (default Assessment & Check-In forms)
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200: { description: "Array of templates with question_count" }
 *   post:
 *     summary: Create a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       201: { description: Template created }
 *
 * /admin/forms-templates/{id}:
 *   put:
 *     summary: Update a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Template updated }
 *   delete:
 *     summary: Delete a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Template deleted }
 *
 * /admin/forms-templates/{id}/questions:
 *   get:
 *     summary: List questions for a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Array of questions }
 *   post:
 *     summary: Add a question to a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       201: { description: Question created }
 *
 * /admin/forms-templates/{id}/questions/reorder:
 *   put:
 *     summary: Reorder questions in a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Questions reordered }
 *
 * /admin/forms-templates/{id}/questions/{qid}:
 *   put:
 *     summary: Update a question in a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *       - { in: path, name: qid, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Question updated }
 *   delete:
 *     summary: Delete a question from a Master Form Template
 *     tags: [Admin, FormTemplates]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *       - { in: path, name: qid, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Question deleted }
 */
// Specific (/questions/reorder) before parameterized (/questions/:qid) so it is not shadowed.
router.get('/forms-templates',                          adminAuthMiddleware, templateController.listTemplates);
router.post('/forms-templates',                         adminAuthMiddleware, templateController.createTemplate);
router.put('/forms-templates/:id',                      adminAuthMiddleware, templateController.updateTemplate);
router.delete('/forms-templates/:id',                   adminAuthMiddleware, templateController.deleteTemplate);
router.get('/forms-templates/:id/questions',            adminAuthMiddleware, templateController.getTemplateQuestions);
router.post('/forms-templates/:id/questions',           adminAuthMiddleware, templateController.createTemplateQuestion);
router.put('/forms-templates/:id/questions/reorder',    adminAuthMiddleware, templateController.reorderTemplateQuestions);
router.put('/forms-templates/:id/questions/:qid',       adminAuthMiddleware, templateController.updateTemplateQuestion);
router.delete('/forms-templates/:id/questions/:qid',    adminAuthMiddleware, templateController.deleteTemplateQuestion);
router.post('/forms-templates/:id/save-draft',          adminAuthMiddleware, templateController.saveTemplateDraft);

/**
 * @openapi
 * /admin/tutorials:
 *   get:
 *     summary: List all coach-portal tutorial video assignments
 *     tags: [Admin, Tutorials]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200: { description: "Array of page_tutorials rows" }
 *
 * /admin/tutorials/{pageKey}:
 *   put:
 *     summary: Assign or update the tutorial video for a coach-portal page
 *     tags: [Admin, Tutorials]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: pageKey, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [youtube_url]
 *             properties:
 *               youtube_url: { type: string }
 *               title:       { type: string }
 *     responses:
 *       200: { description: Tutorial saved }
 *       400: { description: Missing or unrecognized YouTube URL }
 *   delete:
 *     summary: Remove a page's tutorial video assignment
 *     tags: [Admin, Tutorials]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - { in: path, name: pageKey, required: true, schema: { type: string } }
 *     responses:
 *       204: { description: Assignment removed (or already absent) }
 */
router.get('/tutorials',              adminAuthMiddleware, tutorialsController.listTutorials);
router.put('/tutorials/:pageKey',     adminAuthMiddleware, tutorialsController.upsertTutorial);
router.delete('/tutorials/:pageKey',  adminAuthMiddleware, tutorialsController.deleteTutorial);

export default router;
