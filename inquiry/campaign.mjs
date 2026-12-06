import { referralCode, requestJson, validPhone } from './catalog.mjs';
import { createSubmissionController, landingEntryFromSearch, loadCampaignQuotes, stepHref, withLandingEntry } from './showroom/contract.mjs';

const vehicles = [
  { id: '7901f350-40b4-4120-830f-0098c21f01a3', image: '/assets/inquiry-campaign/sorento.webp', brand: '기아', model: '쏘렌토' },
  { id: '2586684f-93dc-4236-9cc6-5c1ab85e2035', image: '/assets/inquiry-campaign/sportage.webp', brand: '기아', model: '스포티지' },
  { id: '6740c395-517e-4e55-8d28-942871ae7d28', image: '/assets/inquiry-campaign/k5.webp', brand: '기아', model: 'K5' },
  { id: 'f12420e9-3f27-483d-8d0c-71160e7ba25f', image: '/assets/inquiry-campaign/avante.webp', brand: '현대', model: '아반떼' },
  { id: '2d46d492-7061-43d0-8cae-e9ca1fadd5cd', image: '/assets/inquiry-campaign/carnival.webp', brand: '기아', model: '카니발' },
  { id: 'f0393eea-cee8-4e35-b859-4e57db9e32c6', image: '/assets/inquiry-campaign/ev3.webp', brand: '기아', model: 'EV3' },
  { id: '06ffdfff-d070-4e89-9a4e-c82942d718b2', image: '/assets/inquiry-campaign/santafe.webp', brand: '현대', model: '싼타페' },
  { id: 'd75193e4-a8f5-45bc-a0dd-fb505d4eedf4', image: '/assets/inquiry-campaign/g80.webp', brand: '제네시스', model: 'G80' },
];
const params = new URLSearchParams(location.search);
let storage;
try { storage = window.localStorage; } catch { /* Attribution in the URL still works. */ }
const code = params.getAll('ref').length > 1 ? '' : referralCode(location.search, storage);
const entry = landingEntryFromSearch(location.search);
const isPreview = !['recarplan.com', 'www.recarplan.com'].includes(location.hostname);
const submission = createSubmissionController({ isPreview });
const forms = [];
const grid = document.querySelector('#vehicle-grid');
const dialog = document.querySelector('#consult-dialog');
const datalist = document.querySelector('#available-vehicles');
const template = document.querySelector('#form-template');
const cardTemplate = document.querySelector('#vehicle-card');
const won = new Intl.NumberFormat('ko-KR');
const generalPriceCells = new Map();
const brandLabels = new Map([['hyundai', '현대'], ['kia', '기아'], ['genesis', '제네시스'],
  ['renault', '르노'], ['르노코리아', '르노'], ['chevrolet', '쉐보레']]);

function fullName(vehicle) {
  return vehicle.brand + ' ' + vehicle.model;
}

function modelKey({ brand, model }) {
  const normalize = value => value.normalize('NFKC').replace(/\s/g, '').toLowerCase();
  const maker = normalize(brand);
  return normalize(brandLabels.get(maker) ?? maker) + '|' + normalize(model);
}

function showPrice(cell, amount) {
  cell.textContent = amount ? '월 ' + won.format(amount) + '원' : '가격 문의';
  cell.dataset.hasPrice = String(Boolean(amount));
}

function renderCards(target, rows, prices) {
  for (const [index, vehicle] of rows.entries()) {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const price = card.querySelector('.vehicle-price');
    price.id = target.id + '-price-' + index;
    card.setAttribute('aria-label', vehicle.model + ' 상담 신청');
    card.setAttribute('aria-describedby', price.id);
    card.querySelector('.vehicle-brand').textContent = vehicle.brand;
    card.querySelector('.vehicle-name').textContent = vehicle.model;
    const image = card.querySelector('img');
    if (vehicle.image) {
      image.src = vehicle.image;
      image.hidden = false;
      image.addEventListener('error', () => { image.hidden = true; }, { once: true });
    }
    if (prices) showPrice(price, vehicle.amount);
    else generalPriceCells.set(vehicle.id, price);
    card.addEventListener('click', () => openInquiry(vehicle));
    target.append(card);
  }
}

function renderAvailability(section, group, quotesByModel) {
  if (!Number.isSafeInteger(group?.total_models) || group.total_models < 0
      || !Array.isArray(group.items) || group.items.length !== Math.min(8, group.total_models)
      || group.items.some(row => typeof row?.brand !== 'string' || !row.brand.trim()
        || typeof row.model !== 'string' || !row.model.trim())) {
    throw new Error('AVAILABILITY_INVALID');
  }
  const message = document.querySelector('#' + section + '-message');
  if (!group.total_models) {
    message.textContent = section === 'instant' ? '공개된 즉시출고 차종이 없어요.' : '현재 공개된 특가 차량이 없어요.';
    return;
  }
  const target = document.querySelector('#' + section + '-grid');
  const rows = group.items.map(item => {
    const quote = quotesByModel.get(modelKey(item));
    return { ...item, image: quote?.image, amount: quote?.amount };
  });
  renderCards(target, rows, true);
  target.hidden = false;
  document.querySelector('#' + section + '-price-basis').hidden = false;
  message.hidden = true;
  if (section === 'instant') {
    const total = document.querySelector('#instant-count');
    const count = document.createElement('strong');
    count.textContent = won.format(group.total_models) + '종';
    total.append(count);
    if (group.total_models > rows.length) total.append(' · ' + rows.length + '종 표시');
    total.hidden = false;
  }
}

async function loadVehicleSections() {
  const quotes = loadCampaignQuotes().catch(() => []);
  const availability = requestJson('/api/v1/inventory/campaign-availability').catch(() => null);
  const rows = await quotes;
  const priceById = new Map(rows.map(row => [row.id, row.amount]));
  for (const [id, cell] of generalPriceCells) showPrice(cell, priceById.get(id));
  const quotesByModel = new Map();
  for (const row of rows) {
    const key = modelKey(row);
    quotesByModel.set(key, quotesByModel.has(key) ? null : row);
  }
  const data = await availability;
  for (const [section, key, message] of [
    ['special', 'special_deals', '특가 차량을 확인하지 못했어요.'],
    ['instant', 'instant_delivery', '즉시출고 일정은 상담에서 확인해 주세요.'],
  ]) {
    try { renderAvailability(section, data?.[key], quotesByModel); }
    catch { document.querySelector('#' + section + '-message').textContent = message; }
  }
}

function setSubmitButtonsDisabled(disabled) {
  for (const form of forms) form.querySelector('button[type=submit]').disabled = disabled;
}

function mountForm(target) {
  target.append(template.content.cloneNode(true));
  const form = target.querySelector('form');
  const result = form.querySelector('.form-result');
  const error = form.querySelector('.form-error');
  const { vehicle, name, phone, privacy, notice } = form.elements;
  if (target.id !== 'hero-form') vehicle.removeAttribute('id');
  vehicle.value = entry.vehicleName;
  form.querySelector('.preview-note').hidden = !isPreview;
  form.querySelector('.referral-disclosure').hidden = !code;
  forms.push(form);

  form.addEventListener('input', event => {
    if (event.target === name || event.target === phone) event.target.setCustomValidity('');
    if (submission.state === 'idle') {
      error.hidden = true;
      result.hidden = true;
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submission.state !== 'idle') return;
    name.setCustomValidity(name.value.trim() ? '' : '이름을 입력해 주세요.');
    phone.setCustomValidity(validPhone(phone.value) ? '' : '휴대폰 번호를 확인해 주세요.');
    if (!form.reportValidity()) return;
    const button = form.querySelector('button[type=submit]');
    const label = button.textContent;
    const contact = { name: name.value, phone: phone.value, agreed: privacy.checked, notice: notice.checked };
    const details = withLandingEntry({
      vehicle_name: vehicle.value.trim() || '상담 시 추천',
      condition_summary: '웹 랜딩 장기렌트 상담',
    }, entry);

    error.hidden = true;
    result.hidden = true;
    setSubmitButtonsDisabled(true);
    form.setAttribute('aria-busy', 'true');
    button.textContent = '접수 확인 중';
    try {
      const receipt = await submission.submit(contact, details, code);
      if (!receipt.preview) {
        for (const item of forms) item.reset();
      } else form.reset();
      result.textContent = receipt.preview
        ? '입력을 확인했어요. 미리보기에서는 문의가 전송되지 않아요.'
        : '상담 신청이 접수됐어요. 남겨주신 연락처로 안내해 드릴게요.';
      result.hidden = false;
    } catch (issue) {
      if (['CONTACT_INVALID', 'INQUIRY_INVALID'].includes(issue.message)) {
        error.textContent = '입력한 내용과 필수 동의 항목을 확인해 주세요.';
      } else if (submission.state === 'idle') {
        error.textContent = '접수에 실패했어요. 입력 내용을 확인한 뒤 다시 신청해 주세요.';
      } else {
        error.textContent = '접수 결과를 확인하지 못했어요. 중복 신청을 피하려면 고객센터로 문의해 주세요.';
      }
      error.hidden = false;
    } finally {
      button.textContent = label;
      form.removeAttribute('aria-busy');
      setSubmitButtonsDisabled(submission.state !== 'idle');
    }
  });
  return form;
}

const heroForm = mountForm(document.querySelector('#hero-form'));
heroForm.setAttribute('aria-label', '장기렌트 견적 상담 입력');
heroForm.querySelector('button[type=submit]').textContent = '견적 상담 요청';
mountForm(document.querySelector('#inline-form'));

const bottomBar = document.querySelector('.bottom-bar');
const heroSection = document.querySelector('.hero');
const consultationBar = new IntersectionObserver(([hero]) => {
  bottomBar.hidden = hero.isIntersecting;
});
consultationBar.observe(heroSection);
const dialogForm = mountForm(document.querySelector('#dialog-form'));

function openInquiry(vehicle) {
  dialogForm.querySelector('.form-result').hidden = true;
  dialogForm.querySelector('.form-error').hidden = ['idle', 'pending'].includes(submission.state);
  if (submission.state === 'succeeded') {
    const result = dialogForm.querySelector('.form-result');
    result.textContent = '이미 상담 신청이 접수됐어요.';
    result.hidden = false;
  } else if (submission.state === 'uncertain') {
    const error = dialogForm.querySelector('.form-error');
    error.textContent = '접수 결과 확인은 고객센터로 문의해 주세요.';
    error.hidden = false;
  }
  if (vehicle) dialogForm.elements.vehicle.value = fullName(vehicle);
  dialog.showModal();
  dialogForm.elements[vehicle ? 'name' : 'vehicle'].focus();
}

for (const vehicle of vehicles) {
  const item = document.createElement('option');
  item.value = fullName(vehicle);
  datalist.append(item);
}
renderCards(grid, vehicles, false);
const vehicleSectionObserver = new IntersectionObserver(entries => {
  if (!entries.some(entry => entry.isIntersecting)) return;
  vehicleSectionObserver.disconnect();
  void loadVehicleSections();
}, { rootMargin: '240px 0px' });
vehicleSectionObserver.observe(document.querySelector('#vehicles'));
vehicleSectionObserver.observe(document.querySelector('#instant'));

document.querySelectorAll('[data-consult]').forEach(button => {
  button.addEventListener('click', () => openInquiry());
});
document.querySelector('#dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  dialogForm.reset();
  dialogForm.elements.vehicle.value = entry.vehicleName;
  dialogForm.elements.name.setCustomValidity('');
  dialogForm.elements.phone.setCustomValidity('');
});

const rail = ['kia', 'hyundai', 'genesis', 'bmw', 'benz'].map(id =>
  '<span class="brand-icon monochrome"><img src="/assets/inquiry-campaign/brand-' + id + '.webp" alt="" decoding="async" width="68" height="25"></span>'
).join('');
const brandSet = '<div class="brand-set"><span class="brand-icon wordmark"><img src="/assets/inquiry-campaign/mark.png" alt="" width="19" height="19"><strong>RE<span>:</span>CAR</strong></span>' + rail + '</div>';
document.querySelector('#brand-track').innerHTML = brandSet + brandSet;

const detailHref = stepHref(location.search, code, entry);
document.querySelector('#detailed-quote').href = detailHref;
document.querySelector('#vehicle-test').href = detailHref.replace('/steps.html', '/showroom.html');
const attribution = new URL(detailHref, location.origin).searchParams;
document.querySelectorAll('a[href="https://recarplan.com/"],a[href="https://recarplan.com/app/"]').forEach(link => {
  const url = new URL(link.href);
  for (const [key, value] of attribution) {
    if (/^(ref|utm_[a-z_]+|gclid|fbclid|msclkid|n_[a-z_]+|NaPm)$/.test(key)) url.searchParams.set(key, value);
  }
  link.href = url.href;
});
