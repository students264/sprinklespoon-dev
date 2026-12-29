const express = require('express')
const mongoose = require('mongoose')
const crypto = require('crypto')
const bcrypt = require('bcrypt')
const Razorpay = require('razorpay')
const { body, validationResult } = require('express-validator');
const app = express();
app.set('trust proxy', 1);
const cookieparser = require('cookie-parser')
const session = require('express-session')
const cron = require('node-cron')
require('dotenv').config()
const path=require('path')
const usermodel = require('./model/users')
const {prodmiddleware} = require('./prodmiddleware');
const adminmodel = require('./model/admin')
const productmodel = require('./model/product')
const Cardmodel = require('./model/card')
const ordermodel = require('./model/order')
const otpmodel = require('./model/otp')
const {connect} = require('./connection')
const port = process.env.PORT;
const url = process.env.MONGO_URI;
let shiprocketToken = null;
let shiprocketTokenExpiresAt = 0;

async function shiprocketRequest(endpoint, options = {}) {
    const baseUrl = 'https://apiv2.shiprocket.in/v1/external';
    if (!shiprocketToken || Date.now() >= shiprocketTokenExpiresAt) {
        if (!process.env.SHIPROCKET_EMAIL || !process.env.SHIPROCKET_PASSWORD) {
            throw new Error('Shiprocket credentials are not configured.');
        }
        const authResponse = await fetch(`${baseUrl}/auth/login`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: process.env.SHIPROCKET_EMAIL, password: process.env.SHIPROCKET_PASSWORD })
        });
        const auth = await authResponse.json();
        if (!authResponse.ok || !auth.token) throw new Error('Shiprocket authentication failed.');
        shiprocketToken = auth.token;
        shiprocketTokenExpiresAt = Date.now() + 9 * 24 * 60 * 60 * 1000;
    }
    const response = await fetch(`${baseUrl}${endpoint}`, {
        ...options,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${shiprocketToken}`, ...(options.headers || {}) }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(`Shiprocket request failed (${response.status}).`);
    return result;
}

async function listShiprocketOrders() {
    const pageSize = 100;
    const firstPage = await shiprocketRequest(`/orders?per_page=${pageSize}&page=1`);
    const orders = Array.isArray(firstPage.data) ? firstPage.data : [];
    const totalPages = Number(firstPage.meta?.pagination?.total_pages || 1);
    for (let page = 2; page <= totalPages; page += 1) {
        const result = await shiprocketRequest(`/orders?per_page=${pageSize}&page=${page}`);
        if (Array.isArray(result.data)) orders.push(...result.data);
    }
    return orders;
}

function mapShiprocketOrder(order) {
    return {
        id: String(order.id || order.shiprocket_order_id || order.order_id || ''),
        referenceId: String(order.channel_order_id || order.reference_order_id || ''),
        name: order.customer_name || order.billing_customer_name || order.shipping_customer_name || 'Shiprocket customer',
        email: order.customer_email || order.billing_email || order.email || '',
        phone: order.customer_phone || order.billing_phone || order.phone || '',
        address: order.customer_address || order.billing_address || order.address || '',
        location: order.customer_city || order.billing_city || order.city || '',
        state: order.customer_state || order.billing_state || order.state || '',
        pincode: order.customer_pincode || order.billing_pincode || order.pincode || '',
        amount: Number(order.total || order.total_amount || order.sub_total || 0),
        status: order.shipment_status || order.current_status || order.status || 'Order created',
        date: order.created_at || order.order_date || order.createdAt
    };
}

async function pushOrderToShiprocket(order) {
    const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION;
    if (!pickupLocation) throw new Error('Shiprocket pickup location is not configured.');
    const payload = {
        order_id: String(order._id),
        order_date: order.createdAt.toISOString(),
        pickup_location: pickupLocation,
        billing_customer_name: order.customer.username,
        billing_last_name: '',
        billing_address: order.customer.address,
        billing_address_2: order.customer.location,
        billing_city: order.customer.location,
        billing_state: order.customer.state?.[0] || '',
        billing_country: 'India',
        billing_pincode: order.customer.pincode,
        billing_email: order.customer.email,
        billing_phone: order.customer.phone.replace(/^\+91/, ''),
        shipping_is_billing: true,
        order_items: order.items.map((item, index) => ({
            name: `${item.text} (${item.weight})`, sku: `SS-${String(order._id).slice(-8)}-${index + 1}`,
            units: item.quantity, selling_price: Number((item.price / item.quantity).toFixed(2))
        })),
        payment_method: order.paymentMethod === 'cod' ? 'COD' : 'Prepaid',
        sub_total: order.total,
        length: Number(process.env.SHIPROCKET_PARCEL_LENGTH || 10),
        breadth: Number(process.env.SHIPROCKET_PARCEL_BREADTH || 10),
        height: Number(process.env.SHIPROCKET_PARCEL_HEIGHT || 10),
        weight: Number(process.env.SHIPROCKET_PARCEL_WEIGHT || 0.5)
    };
    const result = await shiprocketRequest('/orders/create/adhoc', { method: 'POST', body: JSON.stringify(payload) });
    await ordermodel.updateOne({ _id: order._id }, { $set: {
        'shiprocket.orderId': String(result.order_id || ''),
        'shiprocket.shipmentId': String(result.shipment_id || ''),
        'shiprocket.status': 'created', 'shiprocket.error': ''
    } });
}
const CUSTOMER_SESSION_MS = 24 * 60 * 60 * 1000;

async function getActiveCustomer(req) {
    if (!req.cookies.customerId) return null;
    const customer = await usermodel.findById(req.cookies.customerId).lean();
    if (!customer) return null;
    const expiresAt = customer.sessionExpiresAt || new Date((customer.createdAt?.getTime() || Date.now()) + CUSTOMER_SESSION_MS);
    return expiresAt.getTime() > Date.now() ? customer : null;
}

app.use(express.urlencoded({extended:true}))
app.use(express.json())
app.use(cookieparser())
app.use(session({
    name: 'sprinkleSpoonAdminSession',
    secret: process.env.ADMIN_SESSION_SECRET || 'change-this-admin-session-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 24 * 60 * 60 * 1000 }
}))
app.use('/api/admin', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', process.env.ADMIN_PANEL_ORIGIN || 'http://localhost:5173');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
});
app.set('view engine','ejs')
app.set('views',path.resolve(__dirname,'views'))
connect(url).then(()=>{
    console.log('connect with mongodb')
    return usermodel.syncIndexes()
}).catch((err)=>{
    console.log('mongodb connection or index error', err)
})
app.use(express.static(path.join(__dirname, 'public')));

function requireAdmin(req, res, next) {
    if (!req.session?.adminId) return res.status(401).json({ error: 'Admin login required.' });
    next();
}

app.get('/api/admin/auth/me', async (req, res) => {
    try {
        if (!req.session?.adminId) return res.status(401).json({ error: 'Not signed in.' });
        const admin = await adminmodel.findById(req.session.adminId).lean();
        if (!admin) {
            req.session.destroy(() => {});
            return res.status(401).json({ error: 'Session expired.' });
        }
        res.json({ admin: { id: admin._id, email: admin.email } });
    } catch (error) {
        res.status(500).json({ error: 'Unable to verify admin session.' });
    }
});

app.post('/api/admin/auth/register', async (req, res) => {
    try {
        if (await adminmodel.countDocuments()) return res.status(403).json({ error: 'An admin account already exists. Please sign in.' });
        const email = String(req.body.email || '').trim().toLowerCase();
        const password = String(req.body.password || '');
        if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return res.status(400).json({ error: 'Use a valid email and a password of at least 8 characters.' });
        const admin = await adminmodel.create({ email, password: await bcrypt.hash(password, 12) });
        req.session.adminId = admin._id.toString();
        res.status(201).json({ admin: { id: admin._id, email: admin.email } });
    } catch (error) {
        res.status(500).json({ error: 'Unable to create the admin account.' });
    }
});

app.post('/api/admin/auth/login', async (req, res) => {
    try {
        const email = String(req.body.email || '').trim().toLowerCase();
        const admin = await adminmodel.findOne({ email });
        if (!admin || !(await bcrypt.compare(String(req.body.password || ''), admin.password))) return res.status(401).json({ error: 'Invalid email or password.' });
        req.session.adminId = admin._id.toString();
        res.json({ admin: { id: admin._id, email: admin.email } });
    } catch (error) {
        res.status(500).json({ error: 'Unable to sign in.' });
    }
});

app.post('/api/admin/auth/logout', requireAdmin, (req, res) => {
    req.session.destroy(() => res.clearCookie('sprinkleSpoonAdminSession').json({ success: true }));
});

// Read-only data feed for the separate React admin dashboard.
// Keep this endpoint behind admin authentication before exposing it publicly.
app.get('/api/admin/dashboard', requireAdmin, async (req, res) => {
    try {
        const orderDays = String(req.query.orderDays || '30');
        if (!['7', '24', '30', '90', 'all'].includes(orderDays)) {
            return res.status(400).json({ error: 'Unsupported latest orders date range.' });
        }
        const recentOrderFilter = orderDays === 'all'
            ? {}
            : { createdAt: { $gte: new Date(Date.now() - Number(orderDays) * 24 * 60 * 60 * 1000) } };
        const [revenueData, customerCount, orderCount, recentOrders, productData, locationData] = await Promise.all([
            ordermodel.aggregate([{ $group: { _id: null, total: { $sum: '$total' } } }]),
            usermodel.countDocuments(),
            ordermodel.countDocuments(),
            ordermodel.find(recentOrderFilter).sort({ createdAt: -1 }).limit(10).lean(),
            productmodel.find().lean(),
            usermodel.aggregate([
                { $unwind: { path: '$state', preserveNullAndEmptyArrays: true } },
                { $group: { _id: { $ifNull: ['$state', 'Other'] }, customers: { $sum: 1 } } },
                { $sort: { customers: -1 } }, { $limit: 3 }
            ])
        ]);

        const productSales = await ordermodel.aggregate([
            { $unwind: '$items' },
            { $group: { _id: '$items.text', unitsSold: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } },
            { $sort: { unitsSold: -1 } }, { $limit: 5 }
        ]);
        const productByName = new Map(productData.map(product => [product.text, product]));
        const trendingProducts = productSales.map(item => ({
            name: item._id,
            unitsSold: item.unitsSold,
            revenue: item.revenue,
            image: productByName.get(item._id)?.img || '',
            price: productByName.get(item._id)?.options?.[0]?.price || 0
        }));
        const history = await ordermodel.aggregate([
            { $match: { createdAt: { $gte: new Date(Date.now() - 29 * 24 * 60 * 60 * 1000) } } },
            { $group: { _id: { $dateToString: { format: '%d %b', date: '$createdAt' } }, revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]);

        res.json({
            metrics: { revenue: revenueData[0]?.total || 0, customers: customerCount, orders: orderCount },
            recentOrders: recentOrders.map(order => ({
                id: `#${String(order._id).slice(-6).toUpperCase()}`,
                customer: order.customer?.username || 'Guest customer',
                date: order.createdAt,
                status: order.orderStatus === 'cancelled' ? 'Cancelled' : order.orderStatus === 'cancellation_requested' ? 'Cancellation requested' : 'Completed',
                amount: order.total || 0
            })),
            trendingProducts,
            locations: locationData.map(item => ({ name: item._id, customers: item.customers })),
            history
        });
    } catch (error) {
        console.error('Admin dashboard API error:', error);
        res.status(500).json({ error: 'Unable to load dashboard data.' });
    }
});

app.get('/api/admin/customers', requireAdmin, async (req, res) => {
    try {
        const customers = await usermodel.find({}, 'username email phone state location createdAt').sort({ createdAt: -1 }).lean();
        res.json(customers.map(customer => ({
            id: customer._id,
            name: customer.username,
            email: customer.email,
            phone: customer.phone,
            state: Array.isArray(customer.state) ? customer.state.join(', ') : customer.state || '',
            location: customer.location || '',
            joinedAt: customer.createdAt
        })));
    } catch (error) {
        console.error('Admin customers API error:', error);
        res.status(500).json({ error: 'Unable to load customers.' });
    }
});

app.get('/api/admin/orders', requireAdmin, async (req, res) => {
    try {
        const orders = await ordermodel.find().sort({ createdAt: -1 }).lean();
        let shiprocketOrdersById = new Map();
        try {
            const shiprocketOrders = await listShiprocketOrders();
            shiprocketOrders.forEach(shiprocketOrder => {
                const externalId = shiprocketOrder.id || shiprocketOrder.order_id;
                if (externalId) shiprocketOrdersById.set(String(externalId), shiprocketOrder);
            });
        } catch (shiprocketError) {
            console.error('Shiprocket order sync failed:', shiprocketError.message);
        }
        res.json(orders.map(order => {
            const shiprocketOrder = shiprocketOrdersById.get(String(order.shiprocket?.orderId || ''));
            const mappedShiprocketOrder = shiprocketOrder ? mapShiprocketOrder(shiprocketOrder) : null;
            return {
                id: `#${String(order._id).slice(-6).toUpperCase()}`,
                customer: order.customer?.username || 'Guest customer',
                email: order.customer?.email || '',
                phone: order.customer?.phone || '',
                address: order.customer?.address || '',
                location: order.customer?.location || '',
                state: Array.isArray(order.customer?.state) ? order.customer.state.join(', ') : order.customer?.state || '',
                pincode: order.customer?.pincode || '',
                items: order.items || [],
                itemCount: (order.items || []).reduce((total, item) => total + (item.quantity || 0), 0),
                amount: order.total || 0,
                paymentMethod: order.paymentMethod || 'online',
                date: order.createdAt,
                status: order.orderStatus || 'placed',
                shiprocketOrderId: order.shiprocket?.orderId || '',
                shiprocketShipmentId: order.shiprocket?.shipmentId || '',
                shiprocketStatus: mappedShiprocketOrder?.status || order.shiprocket?.trackingStatus || order.shiprocket?.status || 'pending'
            };
        }));
    } catch (error) {
        console.error('Admin orders API error:', error);
        res.status(500).json({ error: 'Unable to load orders.' });
    }
});

app.get('/api/admin/customer-sources', requireAdmin, async (req, res) => {
    try {
        const customers = await usermodel.find({}, 'username email phone state location pincode createdAt').sort({ createdAt: -1 }).lean();
        let shiprocketCustomers = [];
        let shiprocketSyncError = false;
        try {
            shiprocketCustomers = (await listShiprocketOrders()).map(mapShiprocketOrder);
        } catch (shiprocketError) {
            shiprocketSyncError = true;
            console.error('Shiprocket customer list failed:', shiprocketError.message);
        }
        res.json({
            databaseCustomers: customers.map(customer => ({
                id: customer._id,
                name: customer.username,
                email: customer.email,
                phone: customer.phone,
                state: Array.isArray(customer.state) ? customer.state.join(', ') : customer.state || '',
                location: customer.location || '',
                joinedAt: customer.createdAt
            })),
            shiprocketCustomers,
            shiprocketSyncError
        });
    } catch (error) {
        console.error('Admin customer sources API error:', error);
        res.status(500).json({ error: 'Unable to load customer sources.' });
    }
});

app.get('/api/admin/products', requireAdmin, async (req, res) => {
    try {
        const [products, sales] = await Promise.all([
            productmodel.find().sort({ createdAt: -1 }).lean(),
            ordermodel.aggregate([
                { $unwind: '$items' },
                { $group: { _id: '$items.text', unitsSold: { $sum: '$items.quantity' } } }
            ])
        ]);
        const salesByProduct = new Map(sales.map(item => [item._id, item.unitsSold]));
        res.json(products.map(product => ({
            id: product._id,
            name: product.text,
            description: product.description || '',
            image: product.img,
            options: product.options || [],
            unitsSold: salesByProduct.get(product.text) || 0,
            createdAt: product.createdAt
        })));
    } catch (error) {
        console.error('Admin products API error:', error);
        res.status(500).json({ error: 'Unable to load products.' });
    }
});

app.post('/api/admin/products', requireAdmin, async (req, res) => {
    try {
        const text = String(req.body.text || '').trim();
        const description = String(req.body.description || '').trim();
        const img = String(req.body.img || '').trim();
        const options = Array.isArray(req.body.options) ? req.body.options.map(option => ({
            weight: String(option?.weight || '').trim(),
            price: Number(option?.price)
        })) : [];
        if (!text || !description || !img) {
            return res.status(400).json({ error: 'Product name, description, and image URL are required.' });
        }
        if (!options.length || options.some(option => !option.weight || !Number.isFinite(option.price) || option.price < 0)) {
            return res.status(400).json({ error: 'Add at least one valid weight and price.' });
        }
        const product = await productmodel.create({ text, description, img, options });
        res.status(201).json({
            id: product._id,
            name: product.text,
            description: product.description,
            image: product.img,
            options: product.options,
            unitsSold: 0,
            createdAt: product.createdAt
        });
    } catch (error) {
        console.error('Admin product creation API error:', error);
        res.status(500).json({ error: 'Unable to add the product.' });
    }
});

app.delete('/api/admin/products/:productId', requireAdmin, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.productId)) {
            return res.status(400).json({ error: 'Invalid product ID.' });
        }
        const product = await productmodel.findByIdAndDelete(req.params.productId);
        if (!product) return res.status(404).json({ error: 'Product not found.' });
        return res.json({ success: true });
    } catch (error) {
        console.error('Admin product deletion API error:', error);
        return res.status(500).json({ error: 'Unable to delete product.' });
    }
});

app.get('/', prodmiddleware, async(req,res)=>{
    prod = await productmodel.find();
    return res.render('Home',{prod})
})
app.get('/products',(req,res)=>{
    return res.render('Products')
})
app.get('/terms',(req,res)=>{
    return res.render('terms')
})
app.get('/order/user', async (req,res)=>{
    try {
        const customerId = req.cookies.customerId;
        let customer = customerId
            ? await usermodel.findById(customerId).lean()
            : null;
        const now = Date.now();
        if (customer && !customer.sessionExpiresAt) {
            const legacySessionExpiresAt = new Date(customer.createdAt.getTime() + CUSTOMER_SESSION_MS);
            if (legacySessionExpiresAt.getTime() > now) {
                await usermodel.updateOne({ _id: customer._id }, { $set: { sessionExpiresAt: legacySessionExpiresAt } });
                customer.sessionExpiresAt = legacySessionExpiresAt;
            }
        }
        if (customer && customer.sessionExpiresAt && customer.sessionExpiresAt.getTime() <= now) {
            customer = null;
        }
        if (customer) {
            const checkout = await getCheckoutData(req, customer);
            const sessionRemainingMs = Math.max(0, customer.sessionExpiresAt.getTime() - now);
            res.cookie('customerId', customer._id.toString(), {
                maxAge: sessionRemainingMs,
                httpOnly: true,
                sameSite: 'lax',
                path: '/',
                overwrite: true
            });
            return renderCart(req, res, {
                paymentReady: true,
                customer,
                items: checkout.items,
                subtotal: checkout.subtotal,
                gst: checkout.gst,
                checkoutTotal: checkout.total,
                deliveryCharge: 0,
                razorpayKeyId: process.env.RAZORPAY_KEY_ID || ''
            });
        }
        if (req.cookies.customerId) {
            await usermodel.deleteOne({ _id: req.cookies.customerId });
            res.clearCookie('customerId');
        }
        return renderCart(req, res, { showLogin: true });
    } catch (err) {
        console.error('Unable to load customer session:', err);
        return res.status(500).send('Unable to load checkout. Please try again.');
    }
})

async function getCartData(req) {
    const product = await Cardmodel.find({ userid: req.cookies.userId });
    const total = product.reduce((sum, item) => sum + item.Total, 0);
    return { product, total };
}

async function renderCart(req, res, extra = {}) {
    return res.render('cart', { ...(await getCartData(req)), errors: [], ...extra });
}

app.get('/payment',(req,res)=>{
    return res.redirect('/product/cart')
})

async function getCheckoutData(req, customerOverride = null) {
    const customer = customerOverride || await usermodel.findById(req.cookies.customerId).lean();
    const items = await Cardmodel.find({ userid: req.cookies.userId }).lean();
    const subtotal = items.reduce((sum, item) => sum + Number(item.price), 0);
    const gst = Number((subtotal * 0.05).toFixed(2));
    const total = Number((subtotal + gst).toFixed(2));
    return { customer, items, subtotal, gst, total };
}

async function renderPayment(req, res, extra = {}) {
    const checkout = await getCheckoutData(req);
    if (!checkout.customer) {
        return res.redirect('/order/user');
    }
    return res.render('payment', { ...checkout, razorpayKeyId: process.env.RAZORPAY_KEY_ID || '', errors: [], ...extra });
}

app.post('/payment/create-order', async (req, res) => {
    try {
        if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
            return res.status(503).json({ error: 'Razorpay is not configured on the server.' });
        }
        const { total } = await getCheckoutData(req);
        const paymentMethod = req.body.paymentMethod === 'cod' ? 'cod' : 'online';
        const deliveryCharge = paymentMethod === 'cod' ? 100 : 0;
        const amountToPay = paymentMethod === 'cod' ? deliveryCharge : total;
        if (!total || !amountToPay) {
            return res.status(400).json({ error: 'Your cart is empty.' });
        }
        const razorpay = new Razorpay({
            key_id: process.env.RAZORPAY_KEY_ID,
            key_secret: process.env.RAZORPAY_KEY_SECRET
        });
        const order = await razorpay.orders.create({
            amount: Math.round(amountToPay * 100),
            currency: 'INR',
            receipt: `receipt_${Date.now()}`
        });
        return res.json({ orderId: order.id, amount: order.amount, currency: order.currency, paymentMethod, deliveryCharge });
    } catch (err) {
        console.error('Razorpay order creation failed:', err);
        return res.status(500).json({ error: 'Unable to start payment.' });
    }
});

app.post('/payment/verify', async (req, res) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentMethod } = req.body;
        const selectedPaymentMethod = paymentMethod === 'cod' ? 'cod' : 'online';
        const deliveryCharge = selectedPaymentMethod === 'cod' ? 100 : 0;
        const expectedSignature = crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(`${razorpay_order_id}|${razorpay_payment_id}`)
            .digest('hex');
        if (expectedSignature !== razorpay_signature) {
            return res.status(400).json({ error: 'Payment verification failed.' });
        }

        const { customer, items, total } = await getCheckoutData(req);
        if (!customer || !items.length) {
            return res.status(400).json({ error: 'Checkout details are no longer available.' });
        }
        const savedOrder = await ordermodel.create({
            guestid: req.cookies.userId,
            customer: {
                username: customer.username,
                email: customer.email,
                state: customer.state,
                location: customer.location,
                address: customer.Address,
                pin: customer.PIN,
                phone: customer.phone,
                pincode: customer.pincode
            },
            items: items.map(item => ({
                text: item.text,
                weight: item.weight,
                price: item.price,
                quantity: item.quantity
            })),
            total: total + deliveryCharge,
            deliveryCharge,
            paymentMethod: selectedPaymentMethod,
            paymentId: razorpay_payment_id
        });
        let shiprocketSubmitted = false;
        try {
            await pushOrderToShiprocket(savedOrder);
            shiprocketSubmitted = true;
        } catch (shiprocketError) {
            await ordermodel.updateOne({ _id: savedOrder._id }, { $set: {
                'shiprocket.status': 'failed',
                'shiprocket.error': shiprocketError.message.slice(0, 300)
            } });
            console.error('Shiprocket order submission failed:', shiprocketError.message);
        }
        await Cardmodel.deleteMany({ userid: req.cookies.userId });
        return res.json({ success: true, shiprocketSubmitted });
    } catch (err) {
        console.error('Payment verification failed:', err);
        return res.status(500).json({ error: 'Unable to complete the order.' });
    }
});

app.get('/my-orders', async (req, res) => {
    try {
        const customer = await getActiveCustomer(req);
        if (!customer) return res.redirect('/order/user');
        const orders = await ordermodel.find({ 'customer.email': customer.email }).sort({ createdAt: -1 }).lean();
        return res.render('orders', {
            orders,
            cancelledNotice: req.query.cancelled === '1',
            cancellationPending: req.query.cancellationPending === '1'
        });
    } catch (error) {
        console.error('Customer orders page failed:', error);
        return res.status(500).send('Unable to load your orders.');
    }
});

app.post('/my-orders/:orderId/cancel', async (req, res) => {
    try {
        const customer = await getActiveCustomer(req);
        if (!customer) return res.status(401).send('Please verify your customer details before managing orders.');
        if (!mongoose.Types.ObjectId.isValid(req.params.orderId)) return res.sendStatus(404);
        const order = await ordermodel.findOne({ _id: req.params.orderId, 'customer.email': customer.email });
        if (!order) return res.sendStatus(404);
        if (order.orderStatus === 'cancelled') return res.redirect('/my-orders?cancelled=1');
        if (order.orderStatus === 'cancellation_requested' && !order.shiprocket?.cancellationError) {
            return res.redirect('/my-orders?cancellationPending=1');
        }

        order.orderStatus = 'cancellation_requested';
        await order.save();
        try {
            if (order.shiprocket?.orderId && order.shiprocket.status !== 'failed') {
                const shiprocketOrderId = Number(order.shiprocket.orderId);
                if (!Number.isSafeInteger(shiprocketOrderId) || shiprocketOrderId <= 0) {
                    throw new Error('Shiprocket order ID is invalid.');
                }
                const result = await shiprocketRequest('/orders/cancel', {
                    method: 'POST', body: JSON.stringify({ ids: [shiprocketOrderId] })
                });
                if (result.status === false || (result.errors && Object.keys(result.errors).length)) {
                    throw new Error('Shiprocket rejected the cancellation request.');
                }
            }
            order.orderStatus = 'cancelled';
            if (order.shiprocket) {
                if (order.shiprocket.orderId) order.shiprocket.status = 'cancelled';
                order.shiprocket.trackingStatus = 'CANCELLED';
                order.shiprocket.cancellationError = '';
            }
            await order.save();
            return res.redirect('/my-orders?cancelled=1');
        } catch (shiprocketError) {
            if (order.shiprocket) order.shiprocket.cancellationError = shiprocketError.message.slice(0, 300);
            await order.save();
            console.error('Shiprocket cancellation request failed:', shiprocketError.message);
            return res.redirect('/my-orders?cancellationPending=1');
        }
    } catch (error) {
        console.error('Customer order cancellation failed:', error);
        return res.status(500).send('Unable to process your cancellation request.');
    }
});

app.post('/user', [
    body('username').isLength({ min: 3 }).trim().escape(),
    body('email').isEmail().normalizeEmail(),
    body('phone').customSanitizer(value => String(value || '').replace(/[^\d+]/g, '')).matches(/^\+?[1-9]\d{9,14}$/),
    body('address').notEmpty().trim().escape(),
    body('pin').matches(/^\d{6}$/),
], async (req, res) => {

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return renderCart(req, res, { errors: errors.array(), showLogin: true });
    }

    let email;
    try {
        const { username, email: submittedEmail, phone: submittedPhone, state, location, address, pin } = req.body;
        email = submittedEmail.toLowerCase();
        const phone = submittedPhone.startsWith('+') ? submittedPhone : `+91${submittedPhone}`;

        const hashedPin = await bcrypt.hash(pin, 10);

        const pendingUser = {
            username,
            email,
            phone,
            state: Array.isArray(state) ? state : [state],
            location,
            Address: address,
            PIN: hashedPin,
            pincode: pin
        };
        const otp = String(crypto.randomInt(100000, 1000000));
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
        await otpmodel.deleteMany({ email });
        await otpmodel.create({ otp, email, phone, pendingUser, createdAt: new Date() });
        const whatsappLink = `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Your Sprinkle Spoon OTP is ${otp}. It expires in 5 minutes.`)}`;

        return renderCart(req, res, { otpSent: true, otpEmail: email, otpPhone: phone, otpWhatsappLink: whatsappLink, otpExpiresAt: expiresAt.getTime() });

    } catch (err) {
        console.error(err);
        if (email) {
            await otpmodel.deleteMany({ email }).catch(() => {});
        }
        return renderCart(req, res, { errors: [{ msg: 'Unable to create WhatsApp OTP. Please try again.' }] });
    }
});
app.post('/otp/verify', async (req, res) => {
    const email = String(req.body.email || '').toLowerCase();
    const submittedPhone = String(req.body.phone || '');
    try {
        const otp = String(req.body.otp || '').replace(/\D/g, '');
        const pendingOtp = await otpmodel.findOne({
            email,
            otp,
            createdAt: { $gte: new Date(Date.now() - 5 * 60 * 1000) }
        });

        if (!pendingOtp) {
            const pendingRequest = await otpmodel.findOne({
                email,
                createdAt: { $gte: new Date(Date.now() - 5 * 60 * 1000) }
            });
            const phone = submittedPhone || pendingRequest?.phone || '';
            const expiresAt = pendingRequest
                ? pendingRequest.createdAt.getTime() + 5 * 60 * 1000
                : Date.now();
            const whatsappLink = pendingRequest && phone
                ? `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Your Sprinkle Spoon OTP is ${pendingRequest.otp}. It expires in 5 minutes.`)}`
                : '#';
            return renderCart(req, res, {
                otpSent: true,
                otpEmail: email,
                otpPhone: phone,
                otpWhatsappLink: whatsappLink,
                otpExpiresAt: expiresAt,
                otpError: 'Invalid or expired OTP.'
            });
        }

        const pendingUser = pendingOtp.toObject().pendingUser;
        const sessionExpiresAt = new Date(Date.now() + CUSTOMER_SESSION_MS);
        const customer = await usermodel.findOneAndUpdate(
            { email: pendingUser.email },
            { $set: { ...pendingUser, sessionExpiresAt } },
            { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
        );
        res.cookie('customerId', customer._id.toString(), {
            maxAge: CUSTOMER_SESSION_MS,
            httpOnly: true,
            sameSite: 'lax',
            path: '/',
            overwrite: true
        });
        await pendingOtp.deleteOne();
        const checkout = await getCheckoutData(req, customer.toObject());
        return renderCart(req, res, {
            paymentReady: true,
            customer: checkout.customer,
            items: checkout.items,
            subtotal: checkout.subtotal,
            gst: checkout.gst,
            checkoutTotal: checkout.total,
            deliveryCharge: 0,
            razorpayKeyId: process.env.RAZORPAY_KEY_ID || ''
        });
    } catch (err) {
        console.error('OTP verification failed:', err);
        return renderCart(req, res, {
            otpSent: true,
            otpEmail: email,
            otpPhone: submittedPhone,
            otpWhatsappLink: '#',
            otpExpiresAt: Date.now(),
            otpError: 'Unable to verify OTP.'
        });
    }
});
app.post('/cart', async (req, res) => {
    try {
        let { productId, weight, quantity } = req.body;
        let userid = req.cookies.userId;
        if(!userid){
            userid = crypto.randomBytes(3).toString('hex').slice(0, 5);
             res.cookie('userId', userid, {
            maxAge: 12 * 60 * 60 * 1000,
            httpOnly: true
        })
        }
        quantity = parseInt(quantity) || 1;

        const product = await productmodel.findById(productId);

        const selectedOption = product.options.find(
            opt => opt.weight === weight
        );
        const price = selectedOption.price;
        const gst = "5%";
        const total = (price + (5/100))*quantity;
        const existingItem = await Cardmodel.findOne({
            productId,
            weight,
            userid
        });
        if (existingItem) {
            existingItem.quantity += quantity;
            existingItem.price = existingItem.quantity * price;
            await existingItem.save();
        } else {
            await Cardmodel.create({
                productId: product._id,
                userid,
                text: product.text,
                img: product.img,
                weight,
                price: price * quantity,
                quantity,
                GST : gst,
                Total : total,
            });
        }
        res.redirect('/#section');

    } catch (err) {
        console.log(err);
        res.status(500).send("Error");
    }
});
app.get('/product/cart', async (req, res) => {
    return renderCart(req, res);
});
app.get('/request',async(req,res)=>{
    return res.redirect('/#section');
})
app.get('/delete/cart/:id', async (req, res) => {
    try {
        const id = req.params.id;
        await Cardmodel.deleteOne({ _id: id });
        res.redirect('/product/cart');
    } catch (err) {
        console.error(err);
        res.status(500).send('Error deleting item');
    }
});
app.listen(port,(err)=>{
    if(err){
        console.error('error is',err)
    }
    else{
        console.log(`server start on port ${port}`)
    }
})