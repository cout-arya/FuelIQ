import { expect, test } from '@playwright/test';

const startDemo = async (page) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the Demo' }).click();
    await expect(page).toHaveURL('/home');
    await expect(page.getByText("Today's Meals (1)")).toBeVisible();
};

const logFood = async (page, text) => {
    await page.getByRole('textbox').fill(text);
    await page.keyboard.press('Enter');
};

test('a new user can register, onboard and log a first meal', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Full Name').fill('Asha Rao');
    await page.getByLabel('Email Address').fill(`asha-${Date.now()}@example.com`);
    await page.getByLabel('Password', { exact: true }).fill('password123');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL('/onboarding');

    // Body metrics are required before moving on.
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Please fill in your age, height and weight')).toBeVisible();

    await page.getByPlaceholder('25').fill('27');
    await page.getByPlaceholder('170').fill('165');
    await page.getByPlaceholder('70', { exact: true }).fill('60');
    for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: /Start Tracking/ }).click();

    await expect(page).toHaveURL('/home');
    await expect(page.getByText('No meals logged today')).toBeVisible();

    await logFood(page, '2 roti with dahi');
    await expect(page.getByText('300 kcal')).toBeVisible();
    await expect(page.getByText('1 day streak')).toBeVisible();
});

test('the demo opens with a week of data', async ({ page }) => {
    await startDemo(page);
    await expect(page.getByText('7 day streak')).toBeVisible();

    await page.getByRole('link', { name: 'Progress' }).click();
    await expect(page.getByText('7 of 7 days logged')).toBeVisible();
    await expect(page.getByText('Weight Trend')).toBeVisible();
});

test('a meal can be logged and removed', async ({ page }) => {
    await startDemo(page);

    await logFood(page, 'poha');
    await expect(page.getByText("Today's Meals (2)")).toBeVisible();

    await page.getByRole('button', { name: 'Delete poha' }).click();
    await expect(page.getByText("Today's Meals (1)")).toBeVisible();
});

test('a failed log explains why and keeps the text', async ({ page }) => {
    await startDemo(page);

    await logFood(page, 'sushi');
    await expect(page.getByText(/Couldn't estimate nutrition for "sushi"/)).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveValue('sushi');
    await expect(page.getByText("Today's Meals (1)")).toBeVisible();
});

test('progress is shown while a meal is being analysed', async ({ page }) => {
    await startDemo(page);

    await logFood(page, '2 roti with dahi');
    await expect(page.getByText('Reading your meal...')).toBeVisible();
    // Only reachable if the server's updates arrive while it is still working.
    await expect(page.getByText('Calculating macros...')).toBeVisible();
    await expect(page.getByText("Today's Meals (2)")).toBeVisible();
});

test('settings inputs keep focus while typing', async ({ page }) => {
    await startDemo(page);
    await page.getByRole('link', { name: 'Settings' }).click();

    const age = page.getByRole('spinbutton').first();
    await age.click();
    await age.press('ControlOrMeta+a');
    await page.keyboard.type('34', { delay: 80 });
    await expect(age).toHaveValue('34');
    await expect(age).toBeFocused();

    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByText('Profile updated!')).toBeVisible();
});

test('a meal plan can be generated and one meal swapped', async ({ page }) => {
    await startDemo(page);
    await page.getByRole('link', { name: 'Plan' }).click();
    await page.getByRole('button', { name: 'Generate Plan' }).click();

    // The demo profile is vegetarian.
    await expect(page.getByText('Moong Dal Chilla with Curd')).toBeVisible();
    await expect(page.getByText('Paneer Curry with Rice & Dal')).toBeVisible();

    await page.getByTitle('Regenerate this meal').first().click();
    await expect(page.getByText('Poha with Peanuts & Veggies')).toBeVisible();
    await expect(page.getByText('Paneer Curry with Rice & Dal')).toBeVisible();
});

test('signed-out visitors are sent to login, and a wrong password is explained', async ({ page }) => {
    await page.goto('/home');
    await expect(page).toHaveURL('/login');

    await page.getByLabel('Email Address').fill('nobody@example.com');
    await page.getByLabel('Password', { exact: true }).fill('wrong-password');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Invalid email or password')).toBeVisible();
});
