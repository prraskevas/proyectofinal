'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import initialCatalog from '../data.json'

type InventoryItem = {
  sku: string
  producto: string
  pasillo: string
  stockActual: number
  stockMinimo: number
  costoUnitario: number
}

type Notice = {
  type: 'warning' | 'error' | 'success'
  title: string
  message: string
}

const STORAGE_KEY = 'wms-lite-inventory-v1'
const currency = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
const integer = new Intl.NumberFormat('es-ES')

function validateCatalog(catalogoDesconocido: unknown): InventoryItem[] {
  if (!Array.isArray(catalogoDesconocido)) {
    throw new Error('El catálogo inicial no tiene el formato esperado.')
  }

  const codigosSkuRegistrados = new Set<string>()
  return catalogoDesconocido.map((registroCatalogoDesconocido: unknown) => {
    if (typeof registroCatalogoDesconocido !== 'object' || registroCatalogoDesconocido === null) {
      throw new Error('El catálogo contiene un producto inválido.')
    }

    const registroCatalogo = registroCatalogoDesconocido as Record<string, unknown>
    const productoCatalogado: InventoryItem = {
      sku: String(registroCatalogo.sku ?? '').trim(),
      producto: String(registroCatalogo.producto ?? '').trim(),
      pasillo: String(registroCatalogo.pasillo ?? '').trim(),
      stockActual: Number(registroCatalogo.stockActual),
      stockMinimo: Number(registroCatalogo.stockMinimo),
      costoUnitario: Number(registroCatalogo.costoUnitario),
    }

    const codigoSkuNormalizado = productoCatalogado.sku.toLocaleLowerCase()
    if (
      !productoCatalogado.sku ||
      !productoCatalogado.producto ||
      !productoCatalogado.pasillo ||
      !Number.isInteger(productoCatalogado.stockActual) ||
      productoCatalogado.stockActual < 0 ||
      !Number.isInteger(productoCatalogado.stockMinimo) ||
      productoCatalogado.stockMinimo <= 0 ||
      !Number.isFinite(productoCatalogado.costoUnitario) ||
      productoCatalogado.costoUnitario <= 0 ||
      codigosSkuRegistrados.has(codigoSkuNormalizado)
    ) {
      throw new Error('El catálogo contiene datos inválidos o códigos SKU duplicados.')
    }

    codigosSkuRegistrados.add(codigoSkuNormalizado)
    return productoCatalogado
  })
}

function isCritical(productoInventario: InventoryItem) {
  return productoInventario.stockActual <= productoInventario.stockMinimo
}

export default function Page() {
  const [inventory, setInventory] = useState<InventoryItem[]>(initialCatalog)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [selectedSku, setSelectedSku] = useState('')
  const [quantity, setQuantity] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('todos')
  const [currentDate, setCurrentDate] = useState('')

  useEffect(() => {
    setCurrentDate(
      new Intl.DateTimeFormat('es-ES', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date()),
    )

    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      const inventarioGuardado = saved === null ? initialCatalog : validateCatalog(JSON.parse(saved))
      setInventory(inventarioGuardado)
      const criticalCount = inventarioGuardado.filter(isCritical).length
      if (criticalCount > 0) {
        setNotice({
          type: 'warning',
          title: `${criticalCount} SKU en punto de reorden`,
          message: 'Revisa los productos marcados como “Reponer” y programa su reposición.',
        })
      }
    } catch {
      setInventory(initialCatalog)
      setNotice({
        type: 'error',
        title: 'No se pudieron recuperar los datos guardados',
        message: 'Se cargó el catálogo inicial. Puedes restaurarlo con el botón superior.',
      })
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 7000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const productoSeleccionado = inventory.find((productoInventario) => productoInventario.sku === selectedSku)
  const criticalCount = inventory.filter(isCritical).length
  const totalUnits = inventory.reduce((subtotalUnidades, productoInventario) => subtotalUnidades + productoInventario.stockActual, 0)
  const montoValorizacion = inventory.reduce(
    (montoSubtotal, productoInventario) => montoSubtotal + productoInventario.stockActual * productoInventario.costoUnitario,
    0,
  )

  const filteredInventory = useMemo(() => {
    const textoBusqueda = search.trim().toLocaleLowerCase('es')
    return inventory
      .filter((productoInventario) => {
        const matchesSearch = `${productoInventario.sku} ${productoInventario.producto} ${productoInventario.pasillo}`
          .toLocaleLowerCase('es')
          .includes(textoBusqueda)
        const matchesFilter =
          filter === 'todos' ||
          (filter === 'critico' ? isCritical(productoInventario) : !isCritical(productoInventario))
        return matchesSearch && matchesFilter
      })
      .sort((productoA, productoB) =>
        productoA.producto.localeCompare(productoB.producto, 'es')
      )
  }, [filter, inventory, search])

  function saveInventory(inventarioActualizado: InventoryItem[]) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(inventarioActualizado))
      setInventory(inventarioActualizado)
      return true
    } catch {
      setNotice({
        type: 'error',
        title: 'No se pudieron guardar los cambios',
        message: 'El almacenamiento del navegador no está disponible o está lleno.',
      })
      return false
    }
  }

  function handleMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const datosFormularioMovimiento = new FormData(event.currentTarget)
    const skuMovimiento = String(datosFormularioMovimiento.get('sku') ?? '')
    const tipoMovimiento = String(datosFormularioMovimiento.get('type') ?? 'entrada')
    const cantidadMovimiento = Number(datosFormularioMovimiento.get('quantity'))
    const productoMovimiento = inventory.find((productoInventario) => productoInventario.sku === skuMovimiento)

    if (!productoMovimiento) {
      setNotice({
        type: 'error',
        title: 'Selecciona un producto',
        message: 'Elige un SKU del catálogo antes de registrar el movimiento.',
      })
      return
    }
    if (!Number.isInteger(cantidadMovimiento) || cantidadMovimiento <= 0) {
      setNotice({
        type: 'error',
        title: 'Cantidad inválida',
        message: 'La cantidad debe ser un número entero mayor que cero.',
      })
      return
    }
    if (tipoMovimiento === 'salida' && cantidadMovimiento > productoMovimiento.stockActual) {
      setNotice({
        type: 'error',
        title: 'Stock insuficiente',
        message: `Solo hay ${integer.format(productoMovimiento.stockActual)} unidades disponibles de ${productoMovimiento.sku}.`,
      })
      return
    }

    const inventarioActualizado = inventory.map((productoInventario) =>
      productoInventario.sku === skuMovimiento
        ? {
            ...productoInventario,
            stockActual:
              productoInventario.stockActual +
              (tipoMovimiento === 'salida' ? -cantidadMovimiento : cantidadMovimiento),
          }
        : productoInventario,
    )

    if (saveInventory(inventarioActualizado)) {
      setQuantity('')
      setNotice({
        type: 'success',
        title: tipoMovimiento === 'salida' ? 'Salida registrada' : 'Entrada registrada',
        message: `${integer.format(cantidadMovimiento)} unidades ${
          tipoMovimiento === 'salida' ? 'despachadas de' : 'añadidas a'
        } ${productoMovimiento.sku}.`,
      })
    }
  }

  function handleNewProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formularioNuevoProducto = event.currentTarget
    const datosFormularioNuevoProducto = new FormData(formularioNuevoProducto)
    const productoNuevo: InventoryItem = {
      sku: String(datosFormularioNuevoProducto.get('sku') ?? '').trim(),
      producto: String(datosFormularioNuevoProducto.get('product') ?? '').trim(),
      pasillo: String(datosFormularioNuevoProducto.get('aisle') ?? '').trim(),
      stockActual: Number(datosFormularioNuevoProducto.get('stock')),
      stockMinimo: Number(datosFormularioNuevoProducto.get('minimum')),
      costoUnitario: Number(datosFormularioNuevoProducto.get('cost')),
    }

    if (!productoNuevo.sku || !productoNuevo.producto || !productoNuevo.pasillo) {
      setNotice({
        type: 'error',
        title: 'Completa los campos requeridos',
        message: 'El código, la descripción y la ubicación no pueden quedar vacíos.',
      })
      return
    }
    if (inventory.some((productoInventario) =>
      productoInventario.sku.toLocaleLowerCase() === productoNuevo.sku.toLocaleLowerCase()
    )) {
      setNotice({
        type: 'error',
        title: 'Código SKU duplicado',
        message: `Ya existe un producto con el código ${productoNuevo.sku}.`,
      })
      return
    }
    if (
      !Number.isInteger(productoNuevo.stockActual) ||
      productoNuevo.stockActual < 0 ||
      !Number.isInteger(productoNuevo.stockMinimo) ||
      productoNuevo.stockMinimo <= 0 ||
      !Number.isFinite(productoNuevo.costoUnitario) ||
      productoNuevo.costoUnitario <= 0
    ) {
      setNotice({
        type: 'error',
        title: 'Revisa los valores numéricos',
        message: 'El stock debe ser entero y no negativo; el mínimo y el costo deben ser positivos.',
      })
      return
    }

    if (saveInventory([...inventory, productoNuevo])) {
      formularioNuevoProducto.reset()
      setNotice({
        type: 'success',
        title: 'Producto añadido',
        message: `${productoNuevo.sku} se incorporó al inventario.`,
      })
    }
  }

  function restoreCatalog() {
    const catalogoInicialValidado = validateCatalog(initialCatalog)
    if (saveInventory(catalogoInicialValidado)) {
      setSelectedSku('')
      setNotice({
        type: 'success',
        title: 'Inventario restaurado',
        message: 'Se restauró el catálogo inicial. Los cambios guardados fueron reemplazados.',
      })
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegación principal">
        <a className="brand" href="#inicio" aria-label="Warehouse inicio">
          <span className="brand-mark">W</span>
          <span>
            ware<span className="brand-light">house</span>
            <small>CONTROL DE OPERACIONES</small>
          </span>
        </a>
        <div className="nav-caption">ESPACIO DE TRABAJO</div>
        <a className="nav-item active" href="#inventario">
          <span className="nav-icon">▦</span> Inventario <span className="nav-dot" />
        </a>
        <a className="nav-item" href="#movimientos">
          <span className="nav-icon">⇄</span> Movimientos
        </a>
        <div className="sidebar-bottom">
          <span className="online-dot" />
          <span>
            Sistema operativo
            <small>Almacén central · Turno día</small>
          </span>
          <span className="avatar">AM</span>
        </div>
      </aside>

      <main className="main-content" id="inicio">
        <header className="topbar">
          <div className="breadcrumbs">
            Operaciones <span>/</span> <strong>Inventario</strong>
          </div>
          <div className="topbar-right">
            <span className="live-status"><i /> EN VIVO</span>
            <span className="top-date">{currentDate}</span>
            <button className="avatar avatar-button" type="button" aria-label="Perfil de almacén">
              AM
            </button>
          </div>
        </header>

        <div className="page-wrap">
          <section className="page-heading">
            <div>
              <div className="eyebrow"><span /> CENTRO DE CONTROL</div>
              <h1>Inventario</h1>
              <p>Visibilidad en tiempo real de tus existencias y operaciones de almacén.</p>
            </div>
            <button
              className="button button-quiet"
              type="button"
              onClick={restoreCatalog}
            >
              <span aria-hidden="true">↻</span>
              Restaurar datos iniciales
            </button>
          </section>

          <section className="kpi-grid" aria-label="Indicadores de inventario">
            <article className="kpi-card">
              <div className="kpi-top"><span className="kpi-label">Total de SKUs</span><span className="kpi-icon icon-indigo">▦</span></div>
              <div className="kpi-value">{integer.format(inventory.length)}</div>
              <div className="kpi-foot">Referencias activas</div>
            </article>
            <article className="kpi-card">
              <div className="kpi-top"><span className="kpi-label">Unidades totales</span><span className="kpi-icon icon-teal">▤</span></div>
              <div className="kpi-value">{integer.format(totalUnits)}</div>
              <div className="kpi-foot">Unidades disponibles</div>
            </article>
            <article className="kpi-card kpi-alert">
              <div className="kpi-top"><span className="kpi-label">Punto de reorden</span><span className="kpi-icon icon-amber">↗</span></div>
              <div className="kpi-value">{integer.format(criticalCount)}</div>
              <div className="kpi-foot"><span className="alert-foot-dot" /> Requieren reposición</div>
            </article>
            <article className="kpi-card">
              <div className="kpi-top"><span className="kpi-label">Valorización total</span><span className="kpi-icon icon-slate">$</span></div>
              <div className="kpi-value">{currency.format(montoValorizacion)}</div>
              <div className="kpi-foot">Costo de inventario</div>
            </article>
          </section>

          {notice && (
            <section className={`system-alert ${notice.type}`} role="status" aria-live="polite">
              <span className="alert-symbol" aria-hidden="true">!</span>
              <div><strong>{notice.title}</strong><p>{notice.message}</p></div>
              <button
                type="button"
                className="alert-close"
                aria-label="Cerrar mensaje"
                onClick={() => setNotice(null)}
              >
                ×
              </button>
            </section>
          )}

          <section className="operations-grid" aria-label="Operaciones de almacén">
            <article className="panel" id="movimientos">
              <div className="panel-heading">
                <div className="panel-heading-icon movement-icon">⇄</div>
                <div><h2>Registrar movimiento</h2><p>Actualiza las existencias al instante.</p></div>
              </div>
              <form onSubmit={handleMovement} noValidate>
                <label htmlFor="movement-sku">Producto</label>
                <select
                  id="movement-sku"
                  name="sku"
                  required
                  value={selectedSku}
                  onChange={(event) => setSelectedSku(event.target.value)}
                >
                  <option value="">Selecciona un producto…</option>
                  {[...inventory].sort((productoA, productoB) =>
                    productoA.sku.localeCompare(productoB.sku, 'es')
                  ).map((productoInventario) => (
                    <option key={productoInventario.sku} value={productoInventario.sku}>
                      {productoInventario.sku} · {productoInventario.producto} ({integer.format(productoInventario.stockActual)} uds.)
                    </option>
                  ))}
                </select>
                <div className="form-row">
                  <div>
                    <label htmlFor="movement-type">Tipo de movimiento</label>
                    <select id="movement-type" name="type" required defaultValue="entrada">
                      <option value="entrada">↓ Entrada</option>
                      <option value="salida">↑ Salida</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="movement-quantity">Cantidad</label>
                    <input
                      id="movement-quantity"
                      name="quantity"
                      type="number"
                      min="1"
                      step="1"
                      placeholder="Ej. 24"
                      required
                      value={quantity}
                      max={productoSeleccionado?.stockActual}
                      onChange={(event) => setQuantity(event.target.value)}
                    />
                  </div>
                </div>
                <div className="stock-hint">
                  {productoSeleccionado ? (
                    <>Stock disponible: <strong>{integer.format(productoSeleccionado.stockActual)} unidades</strong> · Mínimo: {integer.format(productoSeleccionado.stockMinimo)}</>
                  ) : 'Selecciona un producto para ver su stock.'}
                </div>
                <button className="button button-primary full-width" type="submit">
                  Confirmar movimiento <span aria-hidden="true">→</span>
                </button>
              </form>
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div className="panel-heading-icon add-icon">＋</div>
                <div><h2>Alta de producto</h2><p>Incorpora una nueva referencia al catálogo.</p></div>
              </div>
              <form onSubmit={handleNewProduct} noValidate>
                <div className="form-row">
                  <div><label htmlFor="new-sku">Código SKU</label><input id="new-sku" name="sku" type="text" maxLength={32} placeholder="Ej. SKU-1007" required /></div>
                  <div><label htmlFor="new-product">Descripción</label><input id="new-product" name="product" type="text" maxLength={90} placeholder="Nombre del producto" required /></div>
                </div>
                <div className="form-row">
                  <div><label htmlFor="new-aisle">Pasillo / ubicación</label><input id="new-aisle" name="aisle" type="text" maxLength={24} placeholder="Ej. A-01" required /></div>
                  <div><label htmlFor="new-stock">Stock inicial</label><input id="new-stock" name="stock" type="number" min="0" step="1" placeholder="0" required /></div>
                </div>
                <div className="form-row">
                  <div><label htmlFor="new-minimum">Stock mínimo</label><input id="new-minimum" name="minimum" type="number" min="1" step="1" placeholder="Ej. 10" required /></div>
                  <div>
                    <label htmlFor="new-cost">Costo unitario</label>
                    <div className="input-prefix"><span>$</span><input id="new-cost" name="cost" type="number" min="0.01" step="0.01" placeholder="0.00" required /></div>
                  </div>
                </div>
                <button className="button button-secondary full-width" type="submit">＋ Añadir producto</button>
              </form>
            </article>
          </section>

          <section className="inventory-panel" id="inventario">
            <div className="inventory-header">
              <div>
                <div className="inventory-title-line">
                  <h2>Inventario actual</h2>
                  <span className="count-pill">{inventory.length} {inventory.length === 1 ? 'producto' : 'productos'}</span>
                </div>
                <p>Consulta y monitorea el estado de cada referencia.</p>
              </div>
              <div className="table-tools">
                <label className="search-box">
                  <span aria-hidden="true">⌕</span>
                  <input
                    type="search"
                    placeholder="Buscar SKU o producto…"
                    aria-label="Buscar SKU o producto"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                <select
                  aria-label="Filtrar por estado"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="todos">Todos los estados</option>
                  <option value="critico">Punto de reorden</option>
                  <option value="optimo">Stock óptimo</option>
                </select>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">PRODUCTO</th><th scope="col">UBICACIÓN</th>
                    <th scope="col">STOCK ACTUAL</th><th scope="col">STOCK MÍNIMO</th>
                    <th scope="col">COSTO UNITARIO</th><th scope="col">VALOR TOTAL</th>
                    <th scope="col">ESTADO</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInventory.length === 0 ? (
                    <tr><td colSpan={7} className="table-message">No hay productos que coincidan con la búsqueda.</td></tr>
                  ) : filteredInventory.map((productoInventario) => {
                    const esProductoCritico = isCritical(productoInventario)
                    return (
                      <tr className={esProductoCritico ? 'critical-row' : ''} key={productoInventario.sku}>
                        <td>
                          <div className="product-cell">
                            <span className="product-mark" aria-hidden="true">▧</span>
                            <span><span className="product-name">{productoInventario.producto}</span><span className="product-sku">{productoInventario.sku}</span></span>
                          </div>
                        </td>
                        <td><span className="location-tag">{productoInventario.pasillo}</span></td>
                        <td><div className="stock-cell">{integer.format(productoInventario.stockActual)} uds.</div><div className="sub-cell">{esProductoCritico ? 'En punto de reorden' : 'Disponible'}</div></td>
                        <td>{integer.format(productoInventario.stockMinimo)} uds.</td>
                        <td className="cost-cell">{currency.format(productoInventario.costoUnitario)}</td>
                        <td className="cost-cell">{currency.format(productoInventario.stockActual * productoInventario.costoUnitario)}</td>
                        <td><span className={`stock-badge ${esProductoCritico ? 'badge-critical' : 'badge-optimal'}`}>{esProductoCritico ? 'Reponer' : 'Óptimo'}</span></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>Mostrando {filteredInventory.length} de {inventory.length} productos</span>
              <span className="table-legend"><i /> Punto de reorden <i className="legend-green" /> Stock óptimo</span>
            </div>
          </section>

          <footer className="page-footer">
            <span>WMS LITE <span>·</span> CONTROL DE INVENTARIO</span>
            <span>Los datos se guardan en este navegador.</span>
          </footer>
        </div>
      </main>
    </div>
  )
}
