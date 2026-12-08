import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { WORM_SOLANA_DEMO } from '../../shared/worm-solana-demo.js';

// Start the standalone demo first with `npm run demo`.
// Install the bundled browser with `npm --prefix frontend/app exec -- playwright install --only-shell chromium`.
const local = new URL(process.argv[2] ?? 'http://127.0.0.1:4173');
assert.ok(local.protocol === 'http:' && local.hostname === '127.0.0.1' && !local.username && !local.password,
  'Supply the http://127.0.0.1 origin printed by npm run demo');
const { origin } = local;
const recordingPath = '/solana/api/solana-recording-session';
const parentPath = `/solana/markets/external/event/${WORM_SOLANA_DEMO.eventId}`;
const marketPath = `/solana/markets/external/${WORM_SOLANA_DEMO.marketId}`;
const walkthroughActions = ['login', 'approve_wallet', 'add_demo_funds', 'trade_buy', 'trade_sell', 'withdraw_spei'];
const formatMxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'code' });
const money = minor => formatMxn.format(minor / 100).replace(/\s+/gu, ' ');

async function run(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const attemptedExternalRequests = new Set();
  const unexpectedMutations = [];
  const posts = [];
  const errors = [];
  await context.addInitScript(() => {
    localStorage.setItem('pronos-lang', 'es');
    localStorage.setItem('pronos-points-intro-seen', '1');
  });
  await context.routeWebSocket('**/*', socket => {
    const url = new URL(socket.url());
    if (url.protocol === 'ws:' && url.host === local.host) {
      socket.connectToServer();
    } else {
      attemptedExternalRequests.add(`WEB SOCKET ${url.hostname}`);
      socket.close();
    }
  });
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      attemptedExternalRequests.add(`${request.method()} ${url.hostname} (${request.resourceType()})`);
      return route.abort();
    }
    if (['GET', 'HEAD'].includes(request.method())) return route.continue();
    if (url.pathname === recordingPath && request.method() === 'POST') {
      const body = request.postDataJSON();
      if (walkthroughActions.includes(body?.action)) {
        posts.push(body);
        return route.continue();
      }
    }
    unexpectedMutations.push(`${request.method()} ${url.pathname}`);
    return route.abort();
  });

  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', failure => errors.push(failure.message));
  const currentWallet = () => page.getByRole('dialog', { name: 'Cartera de demo' });
  const trade = page.locator(`[data-worm-recording-trade="${WORM_SOLANA_DEMO.marketId}"]`);
  const portfolio = page.locator('.solana-recording-portfolio');
  const position = portfolio.locator('.solana-recording-portfolio-positions li');

  async function action(name, click) {
    const [response] = await Promise.all([
      page.waitForResponse(item => {
        const url = new URL(item.url());
        const request = item.request();
        return url.origin === origin && url.pathname === recordingPath && request.method() === 'POST'
          && request.postDataJSON()?.action === name;
      }),
      click(),
    ]);
    const result = await response.json();
    assert.equal(response.status(), 200, `${name}: ${result.error ?? response.status()}`);
    assert.equal(result.enabled, true);
    return result.session;
  }

  let step = 'open the Solana home and featured parent chart';
  try {
    const document = await page.goto(`${origin}/solana/`, { waitUntil: 'domcontentloaded' });
    assert.ok(document?.ok(), `Could not load ${origin}/solana/ (${document?.status() ?? 'no response'})`);
    const csp = (await document.headerValue('content-security-policy'))?.split(';').map(directive => directive.trim()) ?? [];
    for (const directive of ['default-src', 'connect-src', 'form-action']) {
      assert.ok(csp.includes(`${directive} 'self'`), `Missing loopback CSP directive ${directive}`);
    }
    await page.getByLabel('Demo local', { exact: true }).waitFor();
    const carousel = page.getByLabel('Mercados en tendencia', { exact: true });
    await carousel.hover();
    const slide = carousel.locator('[aria-roledescription="slide"][aria-hidden="false"] [data-worm-hot-slide]');
    await slide.getByRole('group', { name: /Historial de probabilidades.*flechas/ }).waitFor();
    await slide.locator('.worm-hot-options li').nth(1).waitFor();
    const trendingEventId = await slide.getAttribute('data-worm-hot-slide');
    await slide.getByRole('button', { name: 'Abrir', exact: true }).click();
    await page.waitForURL(`${origin}/solana/markets/external/event/${trendingEventId}`);
    await page.goBack({ waitUntil: 'domcontentloaded' });

    assert.equal(await carousel.locator(`[data-worm-hot-slide="${WORM_SOLANA_DEMO.marketId}"]`).count(), 0);
    const pinned = page.locator(`[data-worm-event="${WORM_SOLANA_DEMO.eventId}"]`);
    const pinnedLink = pinned.getByRole('link', { name: /Ver mercados.*¿Qué precio alcanzará Solana en 2026\?/ });
    await pinnedLink.click();
    await page.waitForURL(`${origin}${parentPath}`);
    await page.getByRole('heading', { level: 1, name: '¿Qué precio alcanzará Solana en 2026?', exact: true }).waitFor();
    const eventChart = page.getByRole('region', { name: 'Historial de probabilidades' });
    const chart = eventChart.getByRole('group', { name: /Historial de probabilidades.*flechas/ });
    await chart.waitFor();
    await chart.press('ArrowRight');
    await page.locator('[data-worm-event-market]').nth(1).waitFor();
    const child = page.locator(`[data-worm-event-market="${WORM_SOLANA_DEMO.marketId}"]`);
    await child.getByRole('button', { name: /^Comprar Sí/ }).click();
    await trade.getByRole('heading', { name: 'Operar', exact: true }).waitFor();
    await child.getByRole('link', { name: 'Baja a 50', exact: true }).click();
    await page.waitForURL(`${origin}${marketPath}`);
    await trade.getByRole('heading', { name: 'Operar', exact: true }).waitFor();

    step = 'sign in with the local sample account';
    await page.locator('.nav-signup-cta').click();
    const login = page.getByRole('dialog', { name: 'Iniciar sesión / Crear cuenta' });
    await login.getByText('Usa una cuenta de muestra para probar el flujo completo.', { exact: true }).waitFor();
    assert.equal(await login.locator('input').count(), 0, 'The sample account asked for credentials');
    const signedIn = await action('login', () => login.getByRole('button', { name: 'Entrar a la demo', exact: true }).click());
    assert.equal(signedIn.role, 'admin');
    assert.equal(signedIn.balanceMinor, 0);
    await login.waitFor({ state: 'hidden' });

    step = 'approve the wallet, verify a sample identity and simulate Apple Pay';
    await page.locator('.solana-recording-wallet-trigger').click();
    const wallet = currentWallet();
    await wallet.getByText(money(0), { exact: true }).waitFor();
    const approved = await action('approve_wallet', () => wallet.getByRole('button', { name: 'Autorizar cartera simulada' }).click());
    assert.equal(approved.walletApproved, true);
    const amount = wallet.getByLabel('Importe para agregar (MXN)');
    await amount.waitFor();
    assert.equal(await amount.inputValue(), '250');
    await amount.fill('500');
    await wallet.getByRole('button', { name: 'Agregar pesos con Apple Pay' }).click();
    await wallet.getByLabel('Nombre completo').fill('Jueza Demo');
    await wallet.getByLabel('CURP', { exact: true }).fill('DEMO000000MDFXXX00');
    const verify = wallet.getByRole('button', { name: 'Verificar identidad', exact: true });
    assert.equal(await verify.isEnabled(), false);
    await wallet.getByRole('button', { name: 'Escanear tu INE' }).click();
    await wallet.getByRole('button', { name: 'Tomar selfie' }).click();
    await verify.click();
    await wallet.getByText('Identidad verificada', { exact: true }).waitFor();
    const applePay = wallet.getByRole('group', { name: 'Apple Pay', exact: true });
    await applePay.getByText(money(50_000), { exact: true }).waitFor();
    const funded = await action('add_demo_funds', () => applePay.getByRole('button', { name: 'Confirmar con Face ID' }).click());
    assert.equal(funded.balanceMinor, 50_000);
    assert.equal(funded.deposit.amountMinor, 50_000);
    assert.ok(Number(funded.deposit.usdc) > 0);
    await wallet.getByText('Depósito simulado', { exact: true }).waitFor();
    await wallet.getByRole('button', { name: 'Cerrar', exact: true }).click();

    step = 'buy and sell part of a Worm position';
    await trade.getByRole('group', { name: 'Resultado' }).getByRole('button', { name: /^Sí\s*52\s*%$/ }).waitFor();
    await trade.getByLabel('Monto en MXN').fill('25');
    await trade.getByText('Ganancia si aciertas', { exact: true }).waitFor();
    const bought = await action('trade_buy', () => trade.getByRole('button', { name: 'Confirmar compra simulada' }).click());
    assert.equal(bought.balanceMinor, 47_500);
    assert.equal(bought.lastTrade.marketId, WORM_SOLANA_DEMO.marketId);
    assert.equal(bought.lastTrade.kind, 'buy');
    assert.equal(bought.lastTrade.priceBps, 5_200);
    const [holding] = bought.positions;
    assert.equal(holding.costMinor, 2_500);
    assert.equal(holding.sharesMinor, 4_807);
    await trade.getByText('Compra simulada confirmada', { exact: true }).waitFor();
    await trade.getByText('Vender', { exact: true }).click();
    const soldShares = Math.floor(holding.sharesMinor / 2);
    await trade.getByLabel('Participaciones a vender').fill(String(soldShares / 100));
    await trade.getByText('Recibirías', { exact: true }).waitFor();
    const sold = await action('trade_sell', () => trade.getByRole('button', { name: 'Confirmar venta simulada' }).click());
    assert.equal(sold.lastTrade.kind, 'sell');
    assert.equal(sold.lastTrade.sharesMinor, soldShares);
    assert.equal(sold.lastTrade.priceBps, 4_900);
    assert.equal(sold.lastTrade.amountMinor, 1_177);
    assert.equal(sold.positions[0].sharesMinor, holding.sharesMinor - soldShares);
    assert.equal(sold.balanceMinor, bought.balanceMinor + sold.lastTrade.amountMinor);
    await trade.getByText('Venta simulada confirmada', { exact: true }).waitFor();

    step = 'reload the portfolio and return through its market link';
    await page.getByRole('navigation').getByRole('link', { name: 'Portafolio', exact: true }).first().click();
    await page.waitForURL(`${origin}/solana/portfolio`);
    const marketLink = position.getByRole('link', { name: holding.title, exact: true });
    await marketLink.waitFor();
    await portfolio.getByText(money(sold.balanceMinor), { exact: true }).waitFor();
    await portfolio.getByRole('heading', { name: 'Última operación simulada' }).waitFor();
    assert.ok((await page.reload({ waitUntil: 'domcontentloaded' }))?.ok());
    await marketLink.waitFor();
    await portfolio.getByText(money(sold.balanceMinor), { exact: true }).waitFor();
    await marketLink.click();
    await page.waitForURL(url => url.pathname === marketPath && url.searchParams.get('outcome') === holding.side);
    await trade.getByText('Venta simulada confirmada', { exact: true }).waitFor();

    step = 'review and confirm the sample SPEI withdrawal';
    await page.locator('.solana-recording-wallet-trigger').click();
    await wallet.getByRole('button', { name: 'Simular retiro SPEI' }).click();
    await wallet.getByRole('button', { name: money(10_000), exact: true }).click();
    await wallet.getByRole('button', { name: 'Revisar retiro SPEI' }).click();
    await wallet.getByText('Banco de prueba', { exact: true }).waitFor();
    await wallet.getByText(/1234$/).waitFor();
    const withdrawn = await action('withdraw_spei', () => wallet.getByRole('button', { name: 'Confirmar retiro simulado' }).click());
    assert.equal(withdrawn.withdrawal.amountMinor, 10_000);
    assert.equal(withdrawn.balanceMinor, sold.balanceMinor - 10_000);
    await wallet.getByText('Comprobante de retiro simulado', { exact: true }).waitFor();

    step = 'check network isolation and simulated requests';
    assert.deepEqual(posts.map(body => body.action), walkthroughActions);
    assert.deepEqual(posts[0], { action: 'login' });
    assert.deepEqual(posts[2], { action: 'add_demo_funds', amountMinor: 50_000 });
    assert.deepEqual(posts[5], { action: 'withdraw_spei', amountMinor: 10_000 });
    assert.deepEqual(unexpectedMutations, []);
    assert.deepEqual([...attemptedExternalRequests], []);
    assert.deepEqual(errors, []);
  } catch (error) {
    throw new Error(`Judge demo failed while trying to ${step}: ${error.message}`, { cause: error });
  } finally {
    if (attemptedExternalRequests.size) {
      console.warn('Blocked external browser requests:', [...attemptedExternalRequests].join(', '));
    }
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  await run(browser);
  console.log('Passed the offline Solana judge walkthrough: parent chart, demo sign-in, wallet, KYC, Apple Pay, Worm buy and sell, portfolio reload, and simulated SPEI.');
} finally {
  await browser.close();
}
