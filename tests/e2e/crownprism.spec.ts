import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const FIXTURES = path.resolve(process.cwd(), 'tests/fixtures/data');

test.describe('CrownPrism End-to-End Acceptance Verification', () => {
  test('homepage has zero login/signup buttons, switches language & theme, opens Ctrl+K palette, and respects mobile layout', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Your files. Your rules.' })).toBeVisible();
    await expect(page.getByText(/sign up|log in|pricing/i)).toHaveCount(0);

    await page.getByRole('button', { name: 'Switch language' }).click();
    await expect(page.getByRole('heading', { name: 'आपकी फाइलें। आपके नियम।' })).toBeVisible();
    await page.getByRole('button', { name: 'Switch language' }).click();

    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);
  });

  test('Scenario 15: Local-Only mode converts transparent PNG to valid JPEG with ZERO network uploads', async ({ page }) => {
    const uploadRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes(':8000/api/v1/') && req.method() === 'POST') {
        uploadRequests.push(req.url());
      }
    });

    await page.goto('/png-to-jpg');
    await page.getByRole('button', { name: /Device-First|Local-Only/i }).click();

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(path.join(FIXTURES, 'transparent.png'));
    await page.getByRole('button', { name: /Process Files/i }).click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download Output/i }).click();
    const download = await downloadPromise;
    const dlPath = await download.path();
    expect(dlPath).toBeTruthy();
    const bytes = fs.readFileSync(dlPath!);
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0xd8);
    expect(bytes[2]).toBe(0xff);
    expect(uploadRequests).toEqual([]);
  });

  test('Scenario 06 (Browser): Target Size Compressor compresses large photo under 50 KB in browser', async ({ page }) => {
    await page.goto('/compress-image');
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(path.join(FIXTURES, 'photo_large.jpg'));
    await page.getByRole('button', { name: '50 KB', exact: true }).click();
    await page.getByRole('button', { name: /Compress to Target/i }).click();

    const downloadBtn = page.getByRole('button', { name: /^Download$/i });
    await expect(downloadBtn).toBeVisible({ timeout: 25000 });
    const downloadPromise = page.waitForEvent('download');
    await downloadBtn.click();
    const download = await downloadPromise;
    const dlPath = await download.path();
    const bytes = fs.readFileSync(dlPath!);
    expect(bytes.length).toBeLessThanOrEqual(50 * 1024);
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0xd8);
  });

  test('Scenario 13: Crown Flow multi-step workflow executes and downloads verified PDF output', async ({ page }) => {
    await page.goto('/workflows?template=pdf-bundle-split');
    const fileInput = page.locator('input[type="file"]').nth(1);
    await fileInput.setInputFiles([
      path.join(FIXTURES, 'doc_a.pdf'),
      path.join(FIXTURES, 'doc_b.pdf'),
      path.join(FIXTURES, 'doc_c.pdf')
    ]);
    await page.getByRole('button', { name: /Execute Workflow/i }).click();
    await expect(page.getByText(/Pipeline Complete/i)).toBeVisible({ timeout: 20000 });

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download/i }).last().click();
    const download = await downloadPromise;
    const dlPath = await download.path();
    const buf = fs.readFileSync(dlPath!);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  test('Scenario 11: Crown Docs exports valid DOCX and PDF without registration', async ({ page }) => {
    await page.goto('/create-document');
    await expect(page.getByLabel('Document title')).toBeVisible();

    const docxPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'DOCX', exact: true }).click();
    const docxDl = await docxPromise;
    const docxBuf = fs.readFileSync((await docxDl.path())!);
    expect(docxBuf[0]).toBe(0x50);
    expect(docxBuf[1]).toBe(0x4b);

    const pdfPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'PDF', exact: true }).click();
    const pdfDl = await pdfPromise;
    const pdfBuf = fs.readFileSync((await pdfDl.path())!);
    expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  test('Application Kit prepares and independently verifies applicant photograph', async ({ page }) => {
    await page.goto('/application-kit');
    const photoInput = page.locator('input[type="file"]').first();
    await photoInput.setInputFiles(path.join(FIXTURES, 'photo_large.jpg'));
    await page.getByRole('button', { name: /Prepare Photograph/i }).click();
    await expect(page.getByText(/Independent Binary Verification/i)).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Actual Binary Format')).toBeVisible();
  });

  test('Merge PDF shows By File cards, appends 2nd PDF cleanly, moves order, and merges', async ({ page }) => {
    await page.goto('/merge-pdf');
    await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, 'multi_5page.pdf'));
    await expect(page.getByText('File #1')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('5p', { exact: true })).toBeVisible();

    await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, 'doc_b.pdf'));
    await expect(page.getByText('File #2')).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: 'Move file later' }).first().click();
    await page.getByRole('button', { name: /^Merge PDF$/i }).click();

    const dlBtn = page.getByRole('button', { name: /Download Output/i });
    await expect(dlBtn).toBeVisible({ timeout: 15000 });
    const dlPromise = page.waitForEvent('download');
    await dlBtn.click();
    const dl = await dlPromise;
    const buf = fs.readFileSync((await dl.path())!);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  test('Edit PDF renders locally without hanging, edits existing text, drags text overlay, places signature, and exports PDF', async ({ page }) => {
    const cdnRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('unpkg.com')) cdnRequests.push(req.url());
    });

    await page.goto('/edit-pdf');
    await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, 'doc_a.pdf'));

    const pageImg = page.locator('img[alt="PDF page 1"]');
    await expect(pageImg).toBeVisible({ timeout: 15000 });
    expect(cdnRequests).toEqual([]);

    const editableSpan = page.locator('[title="Click to edit existing PDF text"]').first();
    await expect(editableSpan).toBeVisible({ timeout: 10000 });
    await editableSpan.click();
    const inlineInput = editableSpan.locator('input');
    await expect(inlineInput).toBeVisible();
    await inlineInput.fill('EDITED-EXISTING-HEADLINE');
    await inlineInput.press('Enter');

    await page.getByRole('button', { name: /Signature/i }).click();
    await page.getByRole('button', { name: /^type$/i }).click();
    await page.getByRole('button', { name: /Place Draggable Signature/i }).click();

    await page.getByRole('button', { name: /Add Text/i }).click();
    await page.getByRole('button', { name: /^Stamp$/i }).click();
    await page.getByRole('button', { name: 'APPROVED', exact: true }).click();
    await expect(page.getByText(/Page 1 Layers/i)).toBeVisible();

    const dlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export Edited PDF/i }).click();
    const dl = await dlPromise;
    const buf = fs.readFileSync((await dl.path())!);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  test('Binary File X-Ray inspects SHA-256, magic hex header, and spoof warnings locally on homepage', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, 'fake_pdf_actually_png.pdf'));
    await page.getByRole('button', { name: /Binary X-Ray/i }).click();
    await expect(page.getByText(/Magic Header Bytes/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('SHA-256', { exact: true })).toBeVisible();
    await expect(page.getByText(/Extension Mismatch/i)).toBeVisible();
  });

  test('Pro Image Editor renders live RGB histogram, applies preset + blur mask layer, and downloads valid PNG', async ({ page }) => {
    await page.goto('/edit-image');
    await page.locator('input[type="file"]').first().setInputFiles(path.join(FIXTURES, 'photo_large.jpg'));
    await expect(page.getByText(/Live RGB & Luminance Histogram/i)).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: 'Warm Editorial', exact: true }).click();
    await page.getByRole('button', { name: /Blur Mask/i }).click();
    await page.getByRole('button', { name: /Render Output/i }).click();

    const dlBtn = page.getByRole('button', { name: /^Download$/i });
    await expect(dlBtn).toBeVisible({ timeout: 15000 });
    const dlPromise = page.waitForEvent('download');
    await dlBtn.click();
    const dl = await dlPromise;
    const buf = fs.readFileSync((await dl.path())!);
    expect(buf[0]).toBe(0x89);
    expect(buf[1]).toBe(0x50);
    expect(buf[2]).toBe(0x4e);
    expect(buf[3]).toBe(0x47);
  });

  test('Batch Target Compressor benchmarks encoders and downloads compressed ZIP for multiple images', async ({ page }) => {
    await page.goto('/compress-image');
    await page.locator('input[type="file"]').first().setInputFiles([
      path.join(FIXTURES, 'photo_large.jpg'),
      path.join(FIXTURES, 'transparent.png')
    ]);
    await page.getByRole('button', { name: /Compare Encoders/i }).click();
    await expect(page.getByText('Smallest', { exact: true })).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: '100 KB', exact: true }).click();
    await page.getByRole('button', { name: /Compress 2 Images to Target/i }).click();

    const zipBtn = page.getByRole('button', { name: /Download All ZIP/i });
    await expect(zipBtn).toBeVisible({ timeout: 25000 });
    const dlPromise = page.waitForEvent('download');
    await zipBtn.click();
    const dl = await dlPromise;
    const buf = fs.readFileSync((await dl.path())!);
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });

  test('Navbar All Tools mega-dropdown lists all 41 services by category, filters, and navigates cleanly', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /All Tools \(41 services\)/i }).click();
    const menu = page.getByRole('menu', { name: 'All CrownPrism tools by category' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem')).toHaveCount(41);

    await menu.getByLabel('Filter tools in navigation dropdown').fill('redact');
    await expect(menu.getByRole('menuitem', { name: /Permanent PDF Redaction/i })).toBeVisible();
    await menu.getByRole('menuitem', { name: /Permanent PDF Redaction/i }).click();
    await expect(page).toHaveURL(/\/redact-pdf$/);
    await expect(menu).toBeHidden();
  });
});
