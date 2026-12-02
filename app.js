'use strict';
const form = document.getElementById('calculator');
const fields = Array.from(form.querySelectorAll('input'));
const total = document.getElementById('total');
const empty = document.getElementById('empty');
const integerFormat = new Intl.NumberFormat('ru-RU');
const groupingSpaces = /[ \u00a0\u202f]/g;

function formatWhileEditing(input, event) {
  const raw = input.value;
  const groupedNumber = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d*)?$/;
  const editingDigits = event.inputType === 'deleteContentBackward' ||
    event.inputType === 'deleteContentForward' ||
    (event.inputType === 'insertText' && /^\d$/.test(event.data || ''));
  if (!groupedNumber.test(raw) && !editingDigits) return;
  if (/[.,].*[ \u00a0\u202f]/.test(raw)) return;
  const compact = raw.replace(groupingSpaces, '');
  if (!/^\d+(?:[.,]\d*)?$/.test(compact)) return;
  const [whole, fraction] = compact.split(/[.,]/);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const formatted = grouped + (fraction === undefined ? '' : ',' + fraction);
  if (raw === formatted) return;
  const start = raw.slice(0, input.selectionStart).replace(groupingSpaces, '').length;
  const end = raw.slice(0, input.selectionEnd).replace(groupingSpaces, '').length;
  const direction = input.selectionDirection;
  const caret = count => {
    let position = 0;
    while (position < formatted.length && count > 0) {
      if (formatted[position] !== '\u00a0') count--;
      position++;
    }
    return position;
  };
  input.value = formatted;
  input.setSelectionRange(caret(start), caret(end), direction);
}

function readDecimal(input) {
  const raw = input.value.trim();
  if (!raw && input.required) throw new Error(input.id === 'area' ? 'Укажите площадь работ.' : 'Укажите цену за 1 м².');
  const numeric = raw || '0';
  if (numeric.startsWith('-')) throw new Error('Введите значение не меньше нуля.');
  const pattern = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d+)?$/;
  if (!pattern.test(numeric)) throw new Error('Введите число, например 18,5.');
  const [whole, fraction = ''] = numeric.replace(groupingSpaces, '').split(/[.,]/);
  const isMoney = input.id === 'rate' || input.id === 'materials';
  if (isMoney && fraction.replace(/0+$/, '').length > 2) {
    throw new Error('Укажите сумму с точностью до копейки.');
  }
  const value = BigInt(whole + fraction);
  const scale = 10n ** BigInt(fraction.length);
  if (input.id === 'discount' && value > 100n * scale) throw new Error('Введите скидку от 0 до 100%.');
  const decimals = isMoney ? fraction.slice(0, 2).padEnd(2, '0') : fraction;
  const label = integerFormat.format(BigInt(whole)) + (decimals ? ',' + decimals : '');
  return { value, scale, label };
}

// Keep exact decimal fractions through the discount, then round half up to kopecks.
function kopecks(value, scale) {
  return (value * 200n + scale) / (2n * scale);
}
function money(amount) {
  const tail = amount % 100n;
  return integerFormat.format(amount / 100n) + ',' + String(tail).padStart(2, '0') + ' ₽';
}
function calculate({area, rate, materials, discount}) {
  const labor = area.value * rate.value;
  const laborScale = area.scale * rate.scale;
  const base = labor * materials.scale + materials.value * laborScale;
  const baseScale = laborScale * materials.scale;
  const percentScale = 100n * discount.scale;
  const finalPrice = kopecks(base * (percentScale - discount.value), baseScale * percentScale);
  const laborPrice = kopecks(labor, laborScale);
  const supplies = kopecks(materials.value, materials.scale);
  return { finalPrice, laborPrice, supplies, saving: laborPrice + supplies - finalPrice };
}
const details = document.getElementById('details');
const copyTools = document.getElementById('copy-tools');
const copyButton = document.getElementById('copy');
const copyStatus = document.getElementById('copy-status');
const manual = document.getElementById('manual');
let estimateText = '';
let calculationVersion = 0;

function clearEstimate() {
  calculationVersion++;
  estimateText = '';
  total.textContent = '—';
  empty.hidden = false;
  details.hidden = true;
  copyTools.hidden = true;
  copyStatus.textContent = '';
  manual.hidden = true;
  manual.value = '';
}
function showEstimate(values) {
  const { finalPrice, laborPrice, supplies, saving } = calculate(values);
  const basis = values.area.label + ' м² × ' + values.rate.label + ' ₽/м²';
  const discountLabel = 'Скидка ' + values.discount.label + '%';
  const saved = (saving ? '−' : '') + money(saving);
  document.getElementById('basis').textContent = basis;
  document.getElementById('labor-cost').textContent = money(laborPrice);
  document.getElementById('materials-cost').textContent = money(supplies);
  document.getElementById('discount-label').textContent = discountLabel;
  document.getElementById('saving').textContent = saved;
  total.textContent = money(finalPrice);
  estimateText = ['Смета ремонта', 'Работы: ' + basis + ' = ' + money(laborPrice),
    'Материалы: ' + money(supplies), discountLabel + ': ' + saved, 'Итого: ' + money(finalPrice)].join('\n');
  empty.hidden = true;
  details.hidden = false;
  copyTools.hidden = false;
}
form.addEventListener('input', event => {
  formatWhileEditing(event.target, event);
  clearEstimate();
  event.target.removeAttribute('aria-invalid');
  document.getElementById(event.target.id + '-error').textContent = '';
});
form.addEventListener('keydown', event => {
  const input = event.target;
  if (!fields.includes(input) || event.ctrlKey || event.metaKey || event.altKey ||
      input.selectionStart !== input.selectionEnd) return;
  const position = input.selectionStart;
  const adjacent = event.key === 'Backspace' ? position - 1 : position;
  if ((event.key === 'Backspace' || event.key === 'Delete') &&
      /[ \u00a0\u202f]/.test(input.value[adjacent] || '')) {
    const next = event.key === 'Backspace' ? position - 1 : position + 1;
    input.setSelectionRange(next, next);
  }
});
for (const input of fields) {
  input.addEventListener('blur', () => {
    if (!input.value.trim()) return;
    try { input.value = readDecimal(input).label; } catch { /* Keep invalid input visible for correction. */ }
  });
}
form.addEventListener('reset', () => {
  clearEstimate();
  for (const input of fields) {
    input.removeAttribute('aria-invalid');
    document.getElementById(input.id + '-error').textContent = '';
  }
  fields[0].focus();
});
copyButton.addEventListener('click', async () => {
  const version = calculationVersion;
  const text = estimateText;
  if (!text) return;
  let copied = false;
  // Embedded previews may deny the Clipboard API; keep the text selectable.
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    if (version !== calculationVersion) return;
    manual.value = text;
    manual.hidden = false;
    manual.focus();
    manual.select();
    try { copied = document.execCommand('copy'); } catch { /* Manual selection stays available. */ }
    if (copied) { manual.hidden = true; copyButton.focus(); }
  }
  if (version !== calculationVersion) return;
  copyStatus.textContent = copied ? 'Смета скопирована.' : 'Скопируйте выделенный текст вручную.';
});
form.addEventListener('submit', event => {
  event.preventDefault();
  clearEstimate();
  const values = {};
  let firstError;
  for (const input of fields) {
    const message = document.getElementById(input.id + '-error');
    try {
      values[input.id] = readDecimal(input);
      if (input.value.trim()) input.value = values[input.id].label;
      input.removeAttribute('aria-invalid');
      message.textContent = '';
    } catch (error) {
      input.setAttribute('aria-invalid', 'true');
      message.textContent = error.message;
      firstError ??= input;
    }
  }
  if (firstError) { firstError.focus(); return; }
  showEstimate(values);
});
