import { expect, test } from '@playwright/test';

test('forgot password shows the same generic confirmation after requesting a reset', async ({ page }) => {
  let requestedEmail = '';
  await page.route('**/auth/forgot-password', async (route) => {
    requestedEmail = route.request().postDataJSON().email;
    await route.fulfill({
      status: 202,
      json: { message: 'If an account exists for that email, reset instructions will be sent.' },
    });
  });

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill('person@example.com');
  await page.getByRole('button', { name: 'Send reset link' }).click();

  await expect(page.getByRole('status')).toContainText('If an account exists for that email');
  expect(requestedEmail).toBe('person@example.com');
});

test('reset token is removed from the URL and successful password change is confirmed', async ({ page }) => {
  const resetToken = 'A'.repeat(43);
  let submittedToken = '';
  await page.route('**/auth/reset-password', async (route) => {
    submittedToken = route.request().postDataJSON().token;
    await route.fulfill({ status: 200, json: { message: 'Password reset successful' } });
  });

  await page.goto(`/reset-password#token=${resetToken}`);
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel('New password').first().fill('new-password-123');
  await page.getByLabel('Confirm new password').fill('new-password-123');
  await page.getByRole('button', { name: 'Update password' }).click();

  expect(submittedToken).toBe(resetToken);
  await expect(page.getByRole('status')).toContainText('Password updated');
  await expect(page).not.toHaveURL(new RegExp(resetToken));
});

test('expired reset token displays recovery guidance', async ({ page }) => {
  await page.route('**/auth/reset-password', (route) =>
    route.fulfill({
      status: 400,
      json: { error: 'Reset link is invalid or expired. Request a new reset link.' },
    })
  );

  await page.goto('/reset-password#token=expired-token');
  await page.getByLabel('New password').first().fill('new-password-123');
  await page.getByLabel('Confirm new password').fill('new-password-123');
  await page.getByRole('button', { name: 'Update password' }).click();

  await expect(page.getByRole('alert')).toContainText('Reset link is invalid or expired');
});
