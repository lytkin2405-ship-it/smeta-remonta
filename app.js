'use strict';

const form = document.getElementById('calculator');
const rooms = document.getElementById('rooms');
const roomType = document.getElementById('room-type');
const roomsError = document.getElementById('rooms-error');
const roomTemplate = document.getElementById('room-template');
const surfaceTemplate = document.getElementById('surface-template');
const surfaceNames = ['Потолок', 'Пол', 'Стены'];
const roomCounts = new Map();
let nextRoomId = 0;

const total = document.getElementById('total');
const empty = document.getElementById('empty');
const roomDetails = document.getElementById('room-details');
const details = document.getElementById('details');
const copyTools = document.getElementById('copy-tools');
const copyButton = document.getElementById('copy');
const copyStatus = document.getElementById('copy-status');
const manual = document.getElementById('manual');
const integerFormat = new Intl.NumberFormat('ru-RU');
const groupingSpaces = /[ \u00a0\u202f]/g;
let estimateText = '';
let calculationVersion = 0;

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
  const numeric = raw || '0';
  if (numeric.startsWith('-')) throw new Error('Введите значение не меньше нуля.');
  const pattern = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d+)?$/;
  if (!pattern.test(numeric)) throw new Error('Введите число, например 18,5.');
  const [whole, fraction = ''] = numeric.replace(groupingSpaces, '').split(/[.,]/);
  const isMoney = input.dataset.field === 'rate' || input.id === 'materials';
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

// Round a nonnegative ruble amount to the nearest kopeck, half up.
function kopecks(value, scale) {
  return (value * 200n + scale) / (2n * scale);
}
function money(amount) {
  const tail = amount % 100n;
  return integerFormat.format(amount / 100n) + ',' + String(tail).padStart(2, '0') + ' ₽';
}

function addRoom(type) {
  const number = (roomCounts.get(type) || 0) + 1;
  roomCounts.set(type, number);
  const name = type + ' ' + integerFormat.format(number);
  const id = 'room-' + (++nextRoomId);
  const room = roomTemplate.content.firstElementChild.cloneNode(true);
  const heading = room.querySelector('.room-name');
  heading.textContent = name;
  heading.id = id + '-name';
  room.setAttribute('aria-labelledby', heading.id);
  room.querySelector('.remove-room').setAttribute('aria-label', 'Удалить помещение «' + name + '»');
  room.querySelector('.room-sum').setAttribute('aria-label', 'Итого за работы: ' + name);

  for (const [index, surfaceName] of surfaceNames.entries()) {
    const row = surfaceTemplate.content.firstElementChild.cloneNode(true);
    const prefix = id + '-surface-' + index;
    const title = row.querySelector('.surface-name');
    title.textContent = surfaceName;
    title.id = prefix + '-name';
    row.setAttribute('aria-labelledby', title.id);
    const output = row.querySelector('.line-sum');
    output.setAttribute('for', prefix + '-area ' + prefix + '-rate');
    output.setAttribute('aria-label', name + ', ' + surfaceName + ', стоимость работ');
    for (const input of row.querySelectorAll('input')) {
      const field = input.dataset.field;
      input.id = prefix + '-' + field;
      const label = row.querySelector('[data-label="' + field + '"]');
      label.htmlFor = input.id;
      const unit = input.nextElementSibling;
      unit.id = input.id + '-unit';
      row.querySelector('[data-error="' + field + '"]').id = input.id + '-error';
      input.setAttribute('aria-describedby', unit.id + ' ' + input.id + '-error');
    }
    room.querySelector('.surfaces').append(row);
  }
  rooms.append(room);
  roomsError.textContent = '';
  return room;
}

function clearEstimate() {
  calculationVersion++;
  estimateText = '';
  total.textContent = '—';
  empty.hidden = false;
  roomDetails.replaceChildren();
  details.hidden = true;
  copyTools.hidden = true;
  copyStatus.textContent = '';
  manual.hidden = true;
  manual.value = '';
}

function setError(input, message) {
  if (message) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  document.getElementById(input.id + '-error').textContent = message;
}

function decimalField(input, requiredMessage, validate) {
  try {
    if (!input.value.trim() && requiredMessage) throw new Error(requiredMessage);
    const result = readDecimal(input);
    if (validate) {
      setError(input, '');
      if (input.value.trim()) input.value = result.label;
    }
    return result;
  } catch (error) {
    if (validate) setError(input, error.message);
    return null;
  }
}

function readPosition(row, validate) {
  const areaInput = row.querySelector('[data-field="area"]');
  const rateInput = row.querySelector('[data-field="rate"]');
  if (!areaInput.value.trim() && !rateInput.value.trim()) {
    for (const input of [areaInput, rateInput]) {
      if (input.hasAttribute('aria-invalid')) setError(input, '');
    }
    return null;
  }
  const area = decimalField(areaInput, 'Укажите площадь поверхности.', validate);
  const rate = decimalField(rateInput, 'Укажите цену за 1 м².', validate);
  if (!area || !rate) return null;
  const cost = kopecks(area.value * rate.value, area.scale * rate.scale);
  return { name: row.querySelector('.surface-name').textContent,
    basis: area.label + ' м² × ' + rate.label + ' ₽/м²', cost };
}

function displayCost(output, cost) {
  const value = cost == null ? '—' : money(cost);
  if (output.value !== value) output.value = value;
}

function readRoom(room, validate) {
  const positions = [];
  for (const row of room.querySelectorAll('.surface')) {
    const position = readPosition(row, validate);
    displayCost(row.querySelector('.line-sum'), position?.cost);
    if (position) positions.push(position);
  }
  const subtotal = positions.reduce((sum, position) => sum + position.cost, 0n);
  displayCost(room.querySelector('.room-sum'), positions.length ? subtotal : null);
  return { name: room.querySelector('.room-name').textContent, positions, subtotal };
}

function appendCost(list, label, amount, basis) {
  const line = document.createElement('div');
  const term = document.createElement('dt');
  const cost = document.createElement('dd');
  term.textContent = label;
  cost.textContent = money(amount);
  if (basis) {
    const note = document.createElement('span');
    note.className = 'basis';
    note.textContent = basis;
    term.append(note);
  } else {
    line.className = 'room-subtotal';
  }
  line.append(term, cost);
  list.append(line);
}

function showEstimate(items, materials, discount) {
  const labor = items.reduce((sum, room) => sum + room.subtotal, 0n);
  const supplies = kopecks(materials.value, materials.scale);
  const base = labor + supplies;
  const percentScale = 100n * discount.scale;
  // The base is in whole kopecks; round the discounted total just once.
  const finalPrice = (base * (percentScale - discount.value) + percentScale / 2n) / percentScale;
  const saving = base - finalPrice;
  const discountLabel = 'Скидка ' + discount.label + '%';
  const savingLabel = (saving ? '−' : '') + money(saving);
  const text = ['Смета ремонта'];
  for (const room of items) {
    const section = document.createElement('section');
    section.className = 'receipt-room';
    const heading = document.createElement('h3');
    heading.textContent = room.name;
    const list = document.createElement('dl');
    list.className = 'breakdown';
    text.push('', room.name);
    for (const line of room.positions) {
      appendCost(list, line.name, line.cost, line.basis);
      text.push(line.name + ': ' + line.basis + ' = ' + money(line.cost));
    }
    appendCost(list, 'Итого по помещению', room.subtotal);
    text.push('Итого по помещению: ' + money(room.subtotal));
    section.append(heading, list);
    roomDetails.append(section);
  }
  document.getElementById('labor-cost').textContent = money(labor);
  document.getElementById('materials-cost').textContent = money(supplies);
  document.getElementById('discount-label').textContent = discountLabel;
  document.getElementById('saving').textContent = savingLabel;
  total.textContent = money(finalPrice);
  text.push('', 'Итого за работы: ' + money(labor), 'Материалы: ' + money(supplies),
    discountLabel + ': ' + savingLabel, 'Итого: ' + money(finalPrice));
  estimateText = text.join('\n');
  empty.hidden = true;
  details.hidden = false;
  copyTools.hidden = false;
}

document.getElementById('add-room').addEventListener('click', () => {
  clearEstimate();
  addRoom(roomType.value).querySelector('input').focus();
});
rooms.addEventListener('click', event => {
  const button = event.target.closest('.remove-room');
  if (!button) return;
  const room = button.closest('.room');
  const adjacent = room.nextElementSibling || room.previousElementSibling;
  room.remove();
  roomsError.textContent = '';
  clearEstimate();
  (adjacent?.querySelector('.remove-room') || roomType).focus();
});
form.addEventListener('input', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  formatWhileEditing(input, event);
  clearEstimate();
  setError(input, '');
  const room = input.closest('.room');
  if (room) {
    roomsError.textContent = '';
    readRoom(room, false);
  }
});
form.addEventListener('keydown', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || event.ctrlKey || event.metaKey || event.altKey ||
      input.selectionStart !== input.selectionEnd) return;
  const position = input.selectionStart;
  const adjacent = event.key === 'Backspace' ? position - 1 : position;
  if ((event.key === 'Backspace' || event.key === 'Delete') &&
      /[ \u00a0\u202f]/.test(input.value[adjacent] || '')) {
    const next = event.key === 'Backspace' ? position - 1 : position + 1;
    input.setSelectionRange(next, next);
  }
});
form.addEventListener('focusout', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.value.trim()) return;
  try { input.value = readDecimal(input).label; } catch { /* Keep invalid input available for correction. */ }
});
form.addEventListener('reset', () => {
  clearEstimate();
  rooms.replaceChildren();
  roomCounts.clear();
  for (const input of [form.elements.materials, form.elements.discount]) setError(input, '');
  addRoom(roomType.options[0].value).querySelector('input').focus();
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
  if (!rooms.children.length) {
    roomsError.textContent = 'Добавьте хотя бы одно помещение.';
    roomType.focus();
    return;
  }
  const items = Array.from(rooms.children, room => readRoom(room, true)).filter(room => room.positions.length);
  const materials = decimalField(form.elements.materials, '', true);
  const discount = decimalField(form.elements.discount, '', true);
  const firstError = form.querySelector('[aria-invalid="true"]');
  if (firstError) { firstError.focus(); return; }
  if (!items.length) {
    roomsError.textContent = 'Укажите площадь и цену хотя бы для одной поверхности.';
    rooms.querySelector('input').focus();
    return;
  }
  roomsError.textContent = '';
  showEstimate(items, materials, discount);
  document.getElementById('receipt-heading').focus();
});

addRoom(roomType.value);
