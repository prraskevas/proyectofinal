(() => {
  'use strict';

  const STORAGE_KEY = 'wms-lite-inventory-v1';
  const currency = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
  const integer = new Intl.NumberFormat('es-ES');
  const elements = {
    movementForm: document.querySelector('#movement-form'), skuForm: document.querySelector('#sku-form'), skuSelect: document.querySelector('#movement-sku'), movementType: document.querySelector('#movement-type'), quantity: document.querySelector('#movement-quantity'), stockHint: document.querySelector('#stock-hint'),
    body: document.querySelector('#inventory-body'), count: document.querySelector('#inventory-count'), summary: document.querySelector('#table-summary'), search: document.querySelector('#search-input'), filter: document.querySelector('#filter-stock'),
    skus: document.querySelector('#kpi-skus'), units: document.querySelector('#kpi-units'), critical: document.querySelector('#kpi-critical'), value: document.querySelector('#kpi-value'), alert: document.querySelector('#system-alert'), alertTitle: document.querySelector('#alert-title'), alertMessage: document.querySelector('#alert-message')
  };
  let inventory = [];
  let alertTimer;

  function validateCatalog(data) {
    if (!Array.isArray(data)) throw new Error('El catálogo inicial no tiene el formato esperado.');
    const codes = new Set();
    return data.map((item) => {
      const record = {
        sku: String(item.sku ?? '').trim(), producto: String(item.producto ?? '').trim(), pasillo: String(item.pasillo ?? '').trim(),
        stockActual: Number(item.stockActual), stockMinimo: Number(item.stockMinimo), costoUnitario: Number(item.costoUnitario)
      };
      if (!record.sku || !record.producto || !record.pasillo || !Number.isInteger(record.stockActual) || record.stockActual < 0 || !Number.isInteger(record.stockMinimo) || record.stockMinimo <= 0 || !Number.isFinite(record.costoUnitario) || record.costoUnitario <= 0 || codes.has(record.sku.toLocaleLowerCase())) {
        throw new Error('El catálogo inicial contiene datos inválidos o códigos SKU duplicados.');
      }
      codes.add(record.sku.toLocaleLowerCase());
      return record;
    });
  }

  function saveInventory() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(inventory));
      return true;
    } catch {
      showMessage('error', 'No se pudieron guardar los cambios', 'El almacenamiento del navegador no está disponible o está lleno. Libera espacio e inténtalo de nuevo.');
      return false;
    }
  }

  function loadSavedInventory(initial) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === null) return initial;
      const parsed = JSON.parse(saved);
      return validateCatalog(parsed);
    } catch {
      showMessage('error', 'No se pudieron recuperar los datos guardados', 'Se cargará el catálogo inicial. Puedes restaurarlo desde el botón superior.');
      return initial;
    }
  }

  function showMessage(type, title, message) {
    window.clearTimeout(alertTimer);
    elements.alert.className = `system-alert ${type}`;
    elements.alertTitle.textContent = title;
    elements.alertMessage.textContent = message;
    elements.alert.hidden = false;
    alertTimer = window.setTimeout(() => { elements.alert.hidden = true; }, 7000);
  }

  function isCritical(item) { return item.stockActual <= item.stockMinimo; }

  function renderKPIs() {
    const units = inventory.reduce((sum, item) => sum + item.stockActual, 0);
    const criticalCount = inventory.filter(isCritical).length;
    const valuation = inventory.reduce((sum, item) => sum + item.stockActual * item.costoUnitario, 0);
    elements.skus.textContent = integer.format(inventory.length);
    elements.units.textContent = integer.format(units);
    elements.critical.textContent = integer.format(criticalCount);
    elements.value.textContent = currency.format(valuation);
  }

  function renderSelector() {
    const selected = elements.skuSelect.value;
    elements.skuSelect.replaceChildren(new Option('Selecciona un producto…', ''));
    [...inventory].sort((a, b) => a.sku.localeCompare(b.sku, 'es')).forEach((item) => {
      const label = `${item.sku} · ${item.producto} (${integer.format(item.stockActual)} uds.)`;
      elements.skuSelect.add(new Option(label, item.sku));
    });
    if (inventory.some((item) => item.sku === selected)) elements.skuSelect.value = selected;
    updateStockHint();
  }

  function renderTable() {
    const query = elements.search.value.trim().toLocaleLowerCase('es');
    const status = elements.filter.value;
    const filtered = inventory.filter((item) => {
      const matchesSearch = `${item.sku} ${item.producto} ${item.pasillo}`.toLocaleLowerCase('es').includes(query);
      const matchesStatus = status === 'todos' || (status === 'critico' ? isCritical(item) : !isCritical(item));
      return matchesSearch && matchesStatus;
    }).sort((a, b) => a.producto.localeCompare(b.producto, 'es'));
    elements.count.textContent = `${inventory.length} ${inventory.length === 1 ? 'producto' : 'productos'}`;
    elements.summary.textContent = `Mostrando ${filtered.length} de ${inventory.length} productos`;
    if (!filtered.length) {
      elements.body.innerHTML = '<tr><td colspan="7" class="table-message">No hay productos que coincidan con la búsqueda.</td></tr>';
      return;
    }
    elements.body.innerHTML = filtered.map((item) => {
      const critical = isCritical(item);
      const safeSku = escapeHTML(item.sku);
      const safeProduct = escapeHTML(item.producto);
      const safeAisle = escapeHTML(item.pasillo);
      const total = item.stockActual * item.costoUnitario;
      const statusLabel = critical ? 'Reponer' : 'Óptimo';
      return `<tr class="${critical ? 'critical-row' : ''}">
        <td><div class="product-cell"><span class="product-mark" aria-hidden="true">▧</span><span><span class="product-name">${safeProduct}</span><span class="product-sku">${safeSku}</span></span></div></td>
        <td><span class="location-tag">${safeAisle}</span></td>
        <td><div class="stock-cell">${integer.format(item.stockActual)} uds.</div><div class="sub-cell">${critical ? 'En punto de reorden' : 'Disponible'}</div></td>
        <td>${integer.format(item.stockMinimo)} uds.</td><td class="cost-cell">${currency.format(item.costoUnitario)}</td><td class="cost-cell">${currency.format(total)}</td>
        <td><span class="stock-badge ${critical ? 'badge-critical' : 'badge-optimal'}">${statusLabel}</span></td>
      </tr>`;
    }).join('');
  }

  function escapeHTML(value) {
    return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  function render() { renderKPIs(); renderSelector(); renderTable(); }

  function updateStockHint() {
    const item = inventory.find((product) => product.sku === elements.skuSelect.value);
    elements.stockHint.innerHTML = item ? `Stock disponible: <strong>${integer.format(item.stockActual)} unidades</strong> · Mínimo: ${integer.format(item.stockMinimo)}` : 'Selecciona un producto para ver su stock.';
    elements.quantity.max = item ? String(item.stockActual) : '';
  }

  elements.movementForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const item = inventory.find((product) => product.sku === elements.skuSelect.value);
    const quantity = Number(elements.quantity.value);
    if (!item) return showMessage('error', 'Selecciona un producto', 'Elige un SKU del catálogo antes de registrar el movimiento.');
    if (!Number.isInteger(quantity) || quantity <= 0) return showMessage('error', 'Cantidad inválida', 'La cantidad debe ser un número entero mayor que cero.');
    const isOutbound = elements.movementType.value === 'salida';
    if (isOutbound && quantity > item.stockActual) return showMessage('error', 'Stock insuficiente', `No se puede despachar ${integer.format(quantity)} unidades de ${item.sku}: solo hay ${integer.format(item.stockActual)} disponibles. El inventario no se modificó.`);
    const previous = item.stockActual;
    item.stockActual += isOutbound ? -quantity : quantity;
    if (!saveInventory()) { item.stockActual = previous; render(); return; }
    render();
    elements.quantity.value = '';
    showMessage('success', isOutbound ? 'Salida registrada' : 'Entrada registrada', `${integer.format(quantity)} unidades ${isOutbound ? 'despachadas de' : 'añadidas a'} ${item.sku}. Stock actualizado: ${integer.format(item.stockActual)} unidades.`);
  });

  elements.skuForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const sku = document.querySelector('#new-sku').value.trim();
    const producto = document.querySelector('#new-product').value.trim();
    const pasillo = document.querySelector('#new-aisle').value.trim();
    const stockActual = Number(document.querySelector('#new-stock').value);
    const stockMinimo = Number(document.querySelector('#new-minimum').value);
    const costoUnitario = Number(document.querySelector('#new-cost').value);
    if (!sku || !producto || !pasillo) return showMessage('error', 'Completa los campos requeridos', 'El código, la descripción y la ubicación no pueden quedar vacíos.');
    if (inventory.some((item) => item.sku.toLocaleLowerCase() === sku.toLocaleLowerCase())) return showMessage('error', 'Código SKU duplicado', `Ya existe un producto con el código ${sku}. Usa un código único.`);
    if (!Number.isInteger(stockActual) || stockActual < 0 || !Number.isInteger(stockMinimo) || stockMinimo <= 0 || !Number.isFinite(costoUnitario) || costoUnitario <= 0) return showMessage('error', 'Revisa los valores numéricos', 'El stock inicial debe ser cero o mayor; el stock mínimo y el costo deben ser positivos. Stocks en unidades enteras.');
    const record = { sku, producto, pasillo, stockActual, stockMinimo, costoUnitario };
    inventory.push(record);
    if (!saveInventory()) { inventory.pop(); render(); return; }
    render();
    elements.skuForm.reset();
    showMessage('success', 'Producto añadido', `${sku} se incorporó al inventario y ya está disponible para registrar movimientos.`);
  });

  elements.skuSelect.addEventListener('change', updateStockHint);
  elements.search.addEventListener('input', renderTable);
  elements.filter.addEventListener('change', renderTable);
  document.querySelector('#alert-close').addEventListener('click', () => { elements.alert.hidden = true; });
  document.querySelector('#reset-button').addEventListener('click', async () => {
    const button = document.querySelector('#reset-button');
    button.disabled = true;
    try {
      const response = await fetch('./data.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const initial = validateCatalog(await response.json());
      inventory = initial;
      if (!saveInventory()) return;
      render();
      showMessage('success', 'Inventario restaurado', 'Se restauró el catálogo inicial desde data.json. Los movimientos y productos guardados fueron reemplazados.');
    } catch {
      showMessage('error', 'No se pudieron restaurar los datos', 'No fue posible cargar data.json. Comprueba que el archivo esté publicado junto a index.html.');
    } finally { button.disabled = false; }
  });

  document.querySelector('#current-date').textContent = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());

  async function initialize() {
    try {
      const response = await fetch('./data.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const initial = validateCatalog(await response.json());
      inventory = loadSavedInventory(initial);
      render();
      if (inventory.filter(isCritical).length) showMessage('warning', `${inventory.filter(isCritical).length} SKU en punto de reorden`, 'Revisa los productos marcados como “Reponer” y programa la reposición para evitar quiebres de stock.');
    } catch {
      elements.body.innerHTML = '<tr><td colspan="7" class="table-message">No se pudo cargar data.json. Verifica que el archivo esté publicado junto a index.html.</td></tr>';
      elements.skuSelect.replaceChildren(new Option('Catálogo no disponible', ''));
      showMessage('error', 'Error al cargar el catálogo', 'Comprueba la conexión y que data.json esté en la raíz del proyecto.');
    }
  }

  initialize();
})();
