import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

const userAgent = navigator.userAgent
if (
  /AppleWebKit/i.test(userAgent) &&
  /Safari/i.test(userAgent) &&
  !/(Chrome|Chromium|CriOS|Edg|OPR|Android)/i.test(userAgent)
) {
  document.documentElement.classList.add('safari-browser')
}

const Icon = ({ name, size = 19 }) => {
  const paths = {
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z', users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75', wallet: 'M20 7V6a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v8a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V7m17 5h2v4h-2a2 2 0 0 1 0-4z', settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm0-13v2m0 15v2m9.5-9.5h-2m-15 0h-2m16.2-6.7-1.4 1.4M6.7 17.3l-1.4 1.4m0-13.4 1.4 1.4m12 10.6 1.4 1.4', bag: 'M6 8h12l1 13H5L6 8zm3 0V5a3 3 0 0 1 6 0v3', box: 'm21 8-9 5-9-5 9-5 9 5zm-18 0v9l9 5 9-5V8M12 13v9', search: 'm21 21-4.35-4.35m2.35-5.15a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0z', bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 13h4', moon: 'M21 12.8A8.5 8.5 0 0 1 11.2 3 7.5 7.5 0 1 0 21 12.8z', menu: 'M4 6h16M4 12h16M4 18h16', dots: 'M5 12h.01M12 12h.01M19 12h.01', filter: 'M4 5h16M7 12h10m-7 7h4', trend: 'M3 17l6-6 4 4 7-8M15 7h5v5', logout: 'M10 17l5-5-5-5m5 5H3m12-8h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4', mail: 'M3 5h18v14H3zM3 6l9 7 9-7', lock: 'M6 10h12v10H6zm3 0V7a3 3 0 0 1 6 0v3'
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

const nav = [['Overview', 'grid'], ['Customers', 'users'], ['Orders', 'bag'], ['Products', 'box'], ['Finance', 'wallet'], ['Settings', 'settings']]
const emptyData = { metrics: { revenue: 0, customers: 0, orders: 0 }, trendingProducts: [], recentOrders: [], locations: [], history: [] }
const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const initials = name => String(name || 'GC').split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()
const dateText = value => value ? new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : '—'

function App() {
  const [active, setActive] = useState('Overview')
  const [query, setQuery] = useState('')
  const [orderDays, setOrderDays] = useState('30')
  const [menuOpen, setMenuOpen] = useState(false)
  const [data, setData] = useState(emptyData)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [admin, setAdmin] = useState(undefined)
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('admin-theme') === 'dark')
  const api = `${import.meta.env.VITE_API_URL || ''}/api/admin/dashboard`

  useEffect(() => {
    localStorage.setItem('admin-theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL || ''}/api/admin/auth/me`, { credentials: 'include' })
      .then(response => response.ok ? response.json() : null)
      .then(result => setAdmin(result?.admin || null))
      .catch(() => setAdmin(null))
  }, [])

  useEffect(() => {
    if (!admin) return
    const controller = new AbortController()
    fetch(`${api}?orderDays=${orderDays}`, { signal: controller.signal, credentials: 'include' })
      .then(response => { if (!response.ok) throw new Error('Dashboard API request failed'); return response.json() })
      .then(result => { setData({ ...emptyData, ...result, metrics: { ...emptyData.metrics, ...result.metrics } }); setError('') })
      .catch(fetchError => { if (fetchError.name !== 'AbortError') setError('Waiting for API connection') })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [api, admin, orderDays])

  const displayedOrders = data.recentOrders.filter(order => `${order.customer} ${order.id}`.toLowerCase().includes(query.toLowerCase()))
  if (admin === undefined) return <div className="auth-screen"><div className="auth-card">Checking admin session…</div></div>
  if (!admin) return <Login onSuccess={setAdmin} />
  const logout = async () => {
    await fetch(`${import.meta.env.VITE_API_URL || ''}/api/admin/auth/logout`, { method: 'POST', credentials: 'include' })
    setAdmin(null)
    setData(emptyData)
  }
  return <div className={darkMode ? 'app-shell dark-theme' : 'app-shell'}>
    <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><span className="brand-mark"><img src="/sprinkle-spoon-logo.png" alt="" /></span><span>sprinkle<br /><b>spoon</b></span></div><div className="store-label">STORE ADMIN</div>
      <nav>{nav.map(([label, icon]) => <button key={label} onClick={() => { setActive(label); setMenuOpen(false) }} className={active === label ? 'nav-item active' : 'nav-item'}><Icon name={icon} /><span>{label}</span></button>)}</nav>
      <button className="logout" onClick={logout}><Icon name="logout" /><span>Log out</span></button>
    </aside>
    {menuOpen && <button className="backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
    <main><header><button className="mobile-menu" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button><div className="welcome">Welcome back, <b>Admin</b><span>Here’s what’s happening with Sprinkle Spoon today.</span></div><div className="top-actions"><button className="icon-button" aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDarkMode(value => !value)}><Icon name="moon" /></button><button className="icon-button notification"><Icon name="bell" /><i>3</i></button><div className="profile"><div className="avatar">SS</div><div><b>Sprinkle Spoon</b><small>Store owner</small></div></div></div></header>
      <section className="content"><div className="page-heading"><div><p className="eyebrow">DASHBOARD {loading ? '• LOADING' : ''}</p><h1>{active}</h1>{error && <span className="api-note">{error} — displaying zero values.</span>}</div><button className="period">This month⌄</button></div>
        {active === 'Overview' && <div className="metric-grid"><Metric icon="trend" color="green" label="Total revenue" value={money(data.metrics.revenue)} note="from completed orders" /><Metric icon="users" color="purple" label="Total customers" value={data.metrics.customers.toLocaleString('en-IN')} note="registered customers" /><Metric icon="bag" color="orange" label="Total orders" value={data.metrics.orders.toLocaleString('en-IN')} note="all store orders" /></div>}
        {active === 'Overview' && <div className="dashboard-grid">
          <section className="card sales-card"><Title title="Store growth" subtitle="Revenue and orders over time" /><Chart history={data.history} /></section>
          <section className="card trending"><Title title="Trending products" subtitle="Top 5 best sellers" /><div className="product-list">{data.trendingProducts.length ? data.trendingProducts.map(product => <div className="product" key={product.name}><span className="product-image">{product.image ? <img src={product.image} alt="" /> : '🥭'}</span><div><b>{product.name}</b><small>{product.unitsSold} units sold</small></div><strong>{money(product.revenue || product.price)}</strong></div>) : <Empty text="No product sales yet" />}</div><button className="see-all">View all products →</button></section>
          <section className="card orders-card"><div className="orders-head"><div><h2>Latest orders</h2><p>Recent purchases from your store</p></div><div className="order-tools"><select className="order-period" aria-label="Filter latest orders by date" value={orderDays} onChange={event => setOrderDays(event.target.value)}><option value="7">Last 7 days</option><option value="24">Last 24 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></select><label><Icon name="search" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search order" /></label><button className="filter"><Icon name="filter" /> Filters</button></div></div><div className="table-wrap"><table><thead><tr><th>ORDER ID</th><th>CUSTOMER</th><th>DATE</th><th>STATUS</th><th className="right">AMOUNT</th></tr></thead><tbody>{displayedOrders.length ? displayedOrders.map(order => <tr key={order.id}><td>{order.id}</td><td><span className="customer-avatar">{initials(order.customer)}</span>{order.customer}</td><td>{dateText(order.date)}</td><td><span className="status delivered">{order.status}</span></td><td className="right">{money(order.amount)}</td></tr>) : <tr><td colSpan="5"><Empty text="No orders found" /></td></tr>}</tbody></table></div><button className="all-orders">View all orders <span>→</span></button></section>
          <section className="card countries"><Title title="Customers" subtitle="By top locations" /><strong className="customer-count">{data.metrics.customers.toLocaleString('en-IN')}</strong><span className="customer-copy">registered customers</span><div className="country-body"><div className="donut"></div><div className="country-key">{data.locations.length ? data.locations.map((location, index) => <span key={location.name}><i className={`key key-${index}`}></i>{location.name}<b>{location.customers}</b></span>) : <Empty text="No customer locations yet" />}</div></div></section>
        </div>}
        {active === 'Customers' && <CustomerSourcesPage />}
        {active === 'Finance' && <FinancePage revenue={data.metrics.revenue} />}
        {active === 'Settings' && <SettingsPage darkMode={darkMode} onToggleTheme={() => setDarkMode(value => !value)} />}
        {['Orders', 'Products'].includes(active) && <ResourcePage type={active.toLowerCase()} />}
      </section></main>
  </div>
}

function ResourcePage({ type }) {
  const [records, setRecords] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [productModalOpen, setProductModalOpen] = useState(false)
  const [productNotice, setProductNotice] = useState('')
  const [productActionError, setProductActionError] = useState('')
  const [deletingProductId, setDeletingProductId] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const api = `${import.meta.env.VITE_API_URL || ''}/api/admin/${type}`
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    fetch(api, { signal: controller.signal, credentials: 'include' })
      .then(response => { if (!response.ok) throw new Error(); return response.json() })
      .then(result => { setRecords(result); setError('') })
      .catch(fetchError => { if (fetchError.name !== 'AbortError') setError('Unable to load data from the API.') })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [api, reloadKey])
  const filtered = records.filter(record => JSON.stringify(record).toLowerCase().includes(search.toLowerCase()))
  const label = type[0].toUpperCase() + type.slice(1)
  const cancelledOrders = type === 'orders' ? records.filter(record => /cancel/i.test(`${record.status || ''} ${record.shiprocketStatus || ''}`)).length : 0
  const rtoOrders = type === 'orders' ? records.filter(record => /rto|return/i.test(`${record.status || ''} ${record.shiprocketStatus || ''}`)).length : 0
  const deleteProduct = async product => {
    if (!window.confirm(`Delete "${product.name}" from the storefront? Existing orders will be kept.`)) return
    setProductActionError('')
    setProductNotice('')
    setDeletingProductId(product.id)
    try {
      const response = await fetch(`${api}/${encodeURIComponent(product.id)}`, {
        method: 'DELETE',
        credentials: 'include'
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to delete product.')
      setRecords(currentRecords => currentRecords.filter(record => record.id !== product.id))
      setProductNotice('Product deleted. Existing orders are unchanged.')
    } catch (deleteError) {
      setProductActionError(deleteError.message)
    } finally {
      setDeletingProductId('')
    }
  }
  return <div className="resource-page-wrap">
    {type === 'orders' && <div className="order-summary-grid">
      <section className="order-summary-card"><span className="order-summary-number">1</span><div><p>Total number of orders</p><h2>{loading ? '—' : records.length}</h2></div></section>
      <section className="order-summary-card"><span className="order-summary-number cancelled">2</span><div><p>Total cancelled orders</p><h2>{loading ? '—' : cancelledOrders}</h2></div></section>
      <section className="order-summary-card"><span className="order-summary-number rto">3</span><div><p>Return to origin (RTO)</p><h2>{loading ? '—' : rtoOrders}</h2></div></section>
    </div>}
    <section className="resource-page card">
      <div className="resource-header">
        <div><h2>All {label}</h2><p>{loading ? 'Loading data from database...' : `${filtered.length} record${filtered.length === 1 ? '' : 's'} from your store`}</p></div>
        <div className="resource-actions">
          {type === 'products' && <button type="button" className="add-product-button" onClick={() => setProductModalOpen(true)}>Add product</button>}
          <label className="resource-search"><Icon name="search" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={`Search ${type}`} /></label>
        </div>
      </div>
      {productNotice && <p className="product-notice" role="status">{productNotice}</p>}
      {productActionError && <p className="product-action-error" role="alert">{productActionError}</p>}
      {error ? <Empty text={error} /> : <div className="table-wrap"><table>{type === 'customers' ? <CustomersTable records={filtered} /> : type === 'orders' ? <OrdersTable records={filtered} /> : <ProductsTable records={filtered} onDelete={deleteProduct} deletingProductId={deletingProductId} />}</table></div>}
    </section>
    {type === 'products' && productModalOpen && <ProductModal onClose={() => setProductModalOpen(false)} onCreated={() => {
      setProductModalOpen(false)
      setProductNotice('Product added successfully.')
      setReloadKey(value => value + 1)
    }} />}
  </div>
}
function CustomerSourcesPage() {
  const [sources, setSources] = useState({ databaseCustomers: [], shiprocketCustomers: [], shiprocketSyncError: false })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const api = `${import.meta.env.VITE_API_URL || ''}/api/admin/customer-sources`
  useEffect(() => {
    const controller = new AbortController()
    fetch(api, { signal: controller.signal, credentials: 'include' })
      .then(response => { if (!response.ok) throw new Error(); return response.json() })
      .then(result => { setSources(result); setError('') })
      .catch(fetchError => { if (fetchError.name !== 'AbortError') setError('Unable to load customer sources.') })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [api])
  const customerKey = customer => String(customer.email || customer.phone || customer.name || customer.id || '').trim().toLowerCase()
  const uniqueCustomers = records => {
    const keys = new Set()
    records.forEach(record => {
      const key = customerKey(record)
      if (key) keys.add(key)
    })
    return keys.size
  }
  const purchasedCustomers = sources.shiprocketCustomers.filter(order => !/cancel/i.test(order.status || ''))
  const cancelledCustomers = sources.shiprocketCustomers.filter(order => /cancel/i.test(order.status || ''))
  return <div className="customer-page">
    <div className="customer-summary-grid">
      <section className="customer-summary-card"><span className="customer-summary-number">1</span><div><p>Total customers</p><h2>{loading ? '—' : uniqueCustomers(sources.databaseCustomers)}</h2></div></section>
      <section className="customer-summary-card"><span className="customer-summary-number purchased">2</span><div><p>Customers who made the purchase</p><h2>{loading ? '—' : uniqueCustomers(purchasedCustomers)}</h2></div></section>
      <section className="customer-summary-card"><span className="customer-summary-number cancelled">3</span><div><p>Customers whose orders were cancelled</p><h2>{loading ? '—' : uniqueCustomers(cancelledCustomers)}</h2></div></section>
    </div>
    <div className="customer-table-grid">
      <section className="resource-page card"><div className="resource-header"><div><h2>All registered users</h2><p>{loading ? 'Loading MongoDB customers...' : `${sources.databaseCustomers.length} registered customers · MongoDB`}</p></div></div>{error ? <Empty text={error} /> : <div className="table-wrap"><table><CustomersTable records={sources.databaseCustomers} /></table></div>}</section>
      <section className="resource-page card"><div className="resource-header"><div><h2>Customers with Shiprocket orders</h2><p>{loading ? 'Loading Shiprocket orders...' : `${sources.shiprocketCustomers.length} orders · Shiprocket`}</p></div></div>{error ? <Empty text={error} /> : sources.shiprocketSyncError ? <Empty text="Shiprocket data is temporarily unavailable." /> : <div className="table-wrap"><table><ShiprocketCustomersTable records={sources.shiprocketCustomers} /></table></div>}</section>
    </div>
  </div>
}
function CustomersTable({ records }) { return <><thead><tr><th>CUSTOMER</th><th>PHONE</th><th>LOCATION</th><th>JOINED</th></tr></thead><tbody>{records.length ? records.map(customer => <tr key={customer.id}><td><span className="customer-avatar">{initials(customer.name)}</span><b>{customer.name}</b><small className="cell-subtitle">{customer.email}</small></td><td>{customer.phone || '—'}</td><td>{[customer.location, customer.state].filter(Boolean).join(', ') || '—'}</td><td>{dateText(customer.joinedAt)}</td></tr>) : <EmptyRow cols="4" text="No customers found" />}</tbody></> }
function ShiprocketCustomersTable({ records }) { return <><thead><tr><th>CUSTOMER</th><th>ORDER</th><th>DELIVERY</th><th>STATUS</th></tr></thead><tbody>{records.length ? records.map(order => <tr key={order.id}><td><b>{order.name}</b><small className="cell-subtitle">{order.email || 'No email from Shiprocket'}</small><small className="cell-subtitle">{order.phone || 'No phone from Shiprocket'}</small></td><td>{order.id || order.referenceId || '—'}<small className="cell-subtitle">{dateText(order.date)} · {money(order.amount)}</small></td><td>{[order.address, order.location, order.state, order.pincode].filter(Boolean).join(', ') || '—'}</td><td><span className="payment-pill">{order.status || 'Order created'}</span></td></tr>) : <EmptyRow cols="4" text="No Shiprocket orders found" />}</tbody></> }
function OrdersTable({ records }) { return <><thead><tr><th>ORDER ID</th><th>CUSTOMER</th><th>DELIVERY ADDRESS</th><th>ITEMS</th><th>PAYMENT</th><th>SHIPROCKET</th><th>STATUS</th><th className="right">TOTAL</th></tr></thead><tbody>{records.length ? records.map(order => <tr key={order.id}><td>{order.id}</td><td><b>{order.customer}</b><small className="cell-subtitle">{order.email}</small><small className="cell-subtitle">{order.phone || 'No phone'}</small></td><td>{[order.address, order.location, order.state, order.pincode].filter(Boolean).join(', ') || '—'}</td><td>{order.items?.map(item => `${item.text} x${item.quantity}`).join(', ') || `${order.itemCount} item${order.itemCount === 1 ? '' : 's'}`}</td><td><span className="payment-pill">{order.paymentMethod.toUpperCase()}</span></td><td><b>{order.shiprocketStatus || 'Not synced'}</b><small className="cell-subtitle">Order {order.shiprocketOrderId || '—'}</small><small className="cell-subtitle">Shipment {order.shiprocketShipmentId || '—'}</small></td><td><span className="payment-pill">{String(order.status || 'placed').replaceAll('_', ' ')}</span><small className="cell-subtitle">{dateText(order.date)}</small></td><td className="right">{money(order.amount)}</td></tr>) : <EmptyRow cols="8" text="No orders found" />}</tbody></> }
function ProductsTable({ records, onDelete, deletingProductId }) { return <><thead><tr><th>PRODUCT</th><th>VARIANTS</th><th>PRICE RANGE</th><th>UNIT LEFT</th><th>ADDED</th><th>ACTIONS</th></tr></thead><tbody>{records.length ? records.map(product => { const prices = product.options.map(option => option.price); const deleting = deletingProductId === product.id; return <tr key={product.id}><td><span className="product-thumb">{product.image ? <img src={product.image} alt="" /> : 'S'}</span><b>{product.name}</b>{product.description && <small className="cell-subtitle product-description-admin">{product.description}</small>}</td><td>{product.options.map(option => option.weight).join(', ') || '—'}</td><td>{prices.length ? `${money(Math.min(...prices))} – ${money(Math.max(...prices))}` : '—'}</td><td>{product.unitsSold}</td><td>{dateText(product.createdAt)}</td><td><button type="button" className="delete-product-button" onClick={() => onDelete(product)} disabled={deleting}>{deleting ? 'Deleting…' : 'Delete'}</button></td></tr> }) : <EmptyRow cols="6" text="No products found" />}</tbody></> }
function ProductModal({ onClose, onCreated }) {
  const [text, setText] = useState('')
  const [description, setDescription] = useState('')
  const [img, setImg] = useState('')
  const [options, setOptions] = useState([{ weight: '', price: '' }])
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const updateOption = (index, field, value) => setOptions(current => current.map((option, optionIndex) => optionIndex === index ? { ...option, [field]: value } : option))
  const addOption = () => setOptions(current => [...current, { weight: '', price: '' }])
  const removeOption = index => setOptions(current => current.length === 1 ? current : current.filter((_, optionIndex) => optionIndex !== index))
  const submit = async event => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/admin/products`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          description: description.trim(),
          img: img.trim(),
          options: options.map(option => ({ weight: option.weight.trim(), price: Number(option.price) }))
        })
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to add product.')
      onCreated()
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setSubmitting(false)
    }
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <form className="product-modal" onSubmit={submit}>
      <div className="product-modal-header"><div><p className="eyebrow">NEW PRODUCT</p><h2>Add product</h2></div><button type="button" className="modal-close" onClick={onClose} aria-label="Close">×</button></div>
      <label className="modal-field"><span>Product name</span><input value={text} onChange={event => setText(event.target.value)} placeholder="Enter product name" required /></label>
      <label className="modal-field"><span>Description</span><textarea value={description} onChange={event => setDescription(event.target.value)} placeholder="Describe the product" rows="3" required /></label>
      <label className="modal-field"><span>Image URL</span><input value={img} onChange={event => setImg(event.target.value)} placeholder="https://example.com/product.jpg" required /></label>
      <div className="variant-section"><div className="variant-heading"><span>Variants</span><button type="button" onClick={addOption}>+ Add variant</button></div>
        {options.map((option, index) => <div className="variant-row" key={index}>
          <label><span>Weight</span><input value={option.weight} onChange={event => updateOption(index, 'weight', event.target.value)} placeholder="250 g" required /></label>
          <label><span>Price</span><input type="number" min="0" step="0.01" value={option.price} onChange={event => updateOption(index, 'price', event.target.value)} placeholder="299" required /></label>
          <button type="button" className="remove-variant" onClick={() => removeOption(index)} disabled={options.length === 1} aria-label="Remove variant">×</button>
        </div>)}
      </div>
      {error && <p className="modal-error" role="alert">{error}</p>}
      <div className="product-modal-actions"><button type="button" className="modal-cancel" onClick={onClose}>Cancel</button><button type="submit" className="modal-save" disabled={submitting}>{submitting ? 'Adding…' : 'Add product'}</button></div>
    </form>
  </div>
}
function EmptyRow({ cols, text }) { return <tr><td colSpan={cols}><Empty text={text} /></td></tr> }
function SettingsPage({ darkMode, onToggleTheme }) {
  const notificationSupported = 'Notification' in window
  const [permission, setPermission] = useState(notificationSupported ? Notification.permission : 'unsupported')
  const requestNotifications = async () => {
    if (!notificationSupported) return
    try {
      setPermission(await Notification.requestPermission())
    } catch {
      setPermission('error')
    }
  }
  const notificationLabel = permission === 'granted' ? 'Enabled' : permission === 'denied' ? 'Blocked in browser settings' : permission === 'unsupported' ? 'Not supported by this browser' : permission === 'error' ? 'Permission request failed' : 'Not enabled'
  return <div className="settings-grid">
    <section className="card setting-card">
      <div className="setting-icon notification-setting"><Icon name="bell" size={22} /></div>
      <div className="setting-copy"><h2>Push notifications</h2><p>Allow this browser to show admin notifications.</p><span className="setting-status">{notificationLabel}</span></div>
      <button type="button" className={`setting-action ${permission === 'granted' ? 'is-on' : ''}`} onClick={requestNotifications} disabled={!notificationSupported || permission === 'granted'}>{permission === 'granted' ? 'Enabled' : 'Enable'}</button>
    </section>
    <section className="card setting-card">
      <div className="setting-icon theme-setting"><Icon name="moon" size={22} /></div>
      <div className="setting-copy"><h2>Appearance</h2><p>Choose the dashboard color theme.</p><span className="setting-status">Currently {darkMode ? 'dark' : 'light'} mode</span></div>
      <button type="button" className="setting-action" onClick={onToggleTheme}>Use {darkMode ? 'light' : 'dark'} mode</button>
    </section>
  </div>
}
function FinancePage({ revenue }) {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const gstRate = 0.05
  const grossRevenue = Number(revenue || 0)
  const gstAmount = grossRevenue - grossRevenue / (1 + gstRate)
  const courierCost = 0
  const actualIncome = Math.max(0, Number(revenue || 0) - gstAmount - courierCost)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.VITE_API_URL || ''}/api/admin/orders`, { signal: controller.signal, credentials: 'include' })
      .then(response => response.ok ? response.json() : [])
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [])
  const downloadGstReport = () => {
    const rows = [
      ['Order ID', 'Customer', 'Date', 'Taxable amount', 'GST 5%', 'Total'],
      ...orders.map(order => [
        order.id,
        order.customer,
        dateText(order.date),
        (Number(order.amount || 0) / (1 + gstRate)).toFixed(2),
        (Number(order.amount || 0) - Number(order.amount || 0) / (1 + gstRate)).toFixed(2),
        Number(order.amount || 0).toFixed(2)
      ])
    ]
    const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `sprinkle-spoon-gst-report-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }
  return <div className="finance-page">
    <div className="finance-summary-grid">
      <section className="finance-summary-card"><span className="finance-summary-number">1</span><div><p>Total revenue</p><h2>{loading ? '—' : money(revenue)}</h2></div></section>
      <section className="finance-summary-card"><span className="finance-summary-number income">2</span><div><p>Actual income after GST and courier service</p><h2>{loading ? '—' : money(actualIncome)}</h2></div></section>
      <section className="finance-summary-card gst-card"><span className="finance-summary-number gst">3</span><div><p>GST report</p><button type="button" className="gst-download" onClick={downloadGstReport} disabled={loading}>Download report <span>↓</span></button></div></section>
    </div>
    <section className="card finance-breakdown">
      <div className="card-title"><div><h2>Finance overview</h2><p>Revenue deductions summary</p></div></div>
      <div className="finance-breakdown-grid">
        <div><span>Gross revenue</span><strong>{money(revenue)}</strong></div>
        <div><span>GST (5%)</span><strong>- {money(gstAmount)}</strong></div>
        <div><span>Courier service</span><strong>- {money(courierCost)}</strong></div>
        <div className="finance-net"><span>Actual income</span><strong>{money(actualIncome)}</strong></div>
      </div>
    </section>
  </div>
}
function Login({ onSuccess }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submit = async event => {
    event.preventDefault()
    setSubmitting(true); setError('')
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/admin/auth/${mode === 'login' ? 'login' : 'register'}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to continue.')
      onSuccess(result.admin)
    } catch (submitError) { setError(submitError.message) } finally { setSubmitting(false) }
  }
  return <div className="auth-screen">
    <form className="auth-card" onSubmit={submit}>
      <section className="auth-brand" aria-label="Sprinkle Spoon">
        <div className="auth-brand-logo"><img src="/sprinkle-spoon-logo.png" alt="Sprinkle Spoon" /></div>
        <div className="auth-brand-copy">
          <h2>Preserving Tradition,<br /><span>Not Chemicals.</span></h2>
          <p>Pure · Natural · Homemade</p>
        </div>
      </section>
      <section className="auth-form">
        <div className="auth-header">
          <p className="eyebrow">SPRINKLE SPOON</p>
        </div>
        <h1>{mode === 'login' ? 'Admin sign in' : 'Create first admin'}</h1>
        <p className="auth-copy">{mode === 'login' ? 'Use your admin account to manage the store.' : 'Set up the secure account for this dashboard.'}</p>
        <label><span className="field-label"><Icon name="mail" size={15} /> Email</span><input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="admin@sprinklespoon.com" /></label>
        <label><span className="field-label"><Icon name="lock" size={15} /> Password</span>
          <div className="password-field">
            <input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength="8" value={password} onChange={event => setPassword(event.target.value)} placeholder="Minimum 8 characters" />
            <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button>
          </div>
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="auth-submit" disabled={submitting}>{submitting ? 'Signing in…' : mode === 'login' ? 'Sign in' : 'Create admin account'}</button>
        <button type="button" className="auth-toggle" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setShowPassword(false) }}>{mode === 'login' ? 'First-time setup? Create the first admin' : 'Already have an admin account? Sign in'}</button>
      </section>
    </form>
  </div>
}
function Title({ title, subtitle }) { return <div className="card-title"><div><h2>{title}</h2><p>{subtitle}</p></div><button className="plain"><Icon name="dots" /></button></div> }
function Empty({ text }) { return <div className="empty-state">{text}</div> }
function Metric({ icon, color, label, value, note }) { return <article className="metric"><span className={`metric-icon ${color}`}><Icon name={icon} /></span><div><p>{label}</p><h2>{value}</h2><small>{note}</small></div></article> }
function Chart({ history }) { return <div className="chart"><div className="y-labels"><span>Revenue</span><span></span><span></span><span></span><span>₹0</span></div><div className="plot"><div className="grid-lines"></div>{history.length ? <div className="chart-values">{history.map(point => <span key={point._id} style={{ height: `${Math.max(8, Math.min(100, point.revenue / Math.max(...history.map(item => item.revenue)) * 100))}%` }} title={`${point._id}: ${money(point.revenue)}`}></span>)}</div> : <Empty text="Revenue history will appear when orders are received" />}</div></div> }

createRoot(document.getElementById('root')).render(<App />)
