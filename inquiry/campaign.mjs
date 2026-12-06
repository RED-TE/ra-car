import { referralCode, validPhone } from './catalog.mjs';
import { createSubmissionController, landingEntryFromSearch, stepHref, withLandingEntry } from './showroom/contract.mjs';

const vehicles = [
  { id: 'sorento', brand: '기아', model: '쏘렌토' },
  { id: 'sportage', brand: '기아', model: '스포티지' },
  { id: 'k5', brand: '기아', model: 'K5' },
  { id: 'avante', brand: '현대', model: '아반떼' },
  { id: 'carnival', brand: '기아', model: '카니발' },
  { id: 'ev3', brand: '기아', model: 'EV3' },
  { id: 'santafe', brand: '현대', model: '싼타페' },
  { id: 'g80', brand: '제네시스', model: 'G80' },
];
const params = new URLSearchParams(location.search);
let storage;
try { storage = window.localStorage; } catch { /* Attribution in the URL still works. */ }
const code = params.getAll('ref').length > 1 ? '' : referralCode(location.search, storage);
const entry = landingEntryFromSearch(location.search);
const isPreview = !['recarplan.com', 'www.recarplan.com'].includes(location.hostname);
const submission = createSubmissionController({ isPreview });
const forms = [];
const makerFilters = ['전체', '기아', '현대', '제네시스'];
const filters = document.querySelector('#filters');
const makerGrid = document.querySelector('#maker-grid');
const grid = document.querySelector('#vehicle-grid');
const dialog = document.querySelector('#consult-dialog');
const datalist = document.querySelector('#available-vehicles');
const template = document.querySelector('#form-template');

function fullName(vehicle) {
  return vehicle.brand + ' ' + vehicle.model;
}

function renderCards(rows) {
  return rows.map(({id, brand, model}) =>
    '<button type="button" class="vehicle" data-vehicle="' + id + '" aria-label="' + model + ' 상담 신청">' +
    '<span class="vehicle-art"><span class="vehicle-brand">' + brand + '</span>' +
    '<img class="vehicle-image" loading="lazy" decoding="async" src="/assets/inquiry-campaign/' + id + '.webp" alt="" width="320" height="132"></span>' +
    '<strong class="vehicle-name">' + model + '</strong>' +
    '<span class="vehicle-action">상담 신청 <span aria-hidden="true">›</span></span></button>'
  ).join('');
}

function renderMakers(maker = '전체') {
  const rows = vehicles.filter(vehicle => maker === '전체' || vehicle.brand === maker);
  makerGrid.innerHTML = renderCards(rows);
  document.querySelector('#filter-status').textContent = maker + ' 차량 ' + rows.length + '대';
  filters.querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.maker === maker));
  });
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
grid.innerHTML = renderCards(vehicles);
for (const cards of [grid, makerGrid]) {
  cards.addEventListener('click', event => {
    const button = event.target.closest('[data-vehicle]');
    if (button) openInquiry(vehicles.find(vehicle => vehicle.id === button.dataset.vehicle));
  });
}

filters.innerHTML = makerFilters.map(maker =>
  '<button type="button" class="filter" data-maker="' + maker + '" aria-pressed="false">' + maker + '</button>'
).join('');
filters.addEventListener('click', event => {
  const button = event.target.closest('[data-maker]');
  if (button) renderMakers(button.dataset.maker);
});
renderMakers();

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
