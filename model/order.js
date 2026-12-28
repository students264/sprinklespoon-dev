const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    guestid: {
        type: String,
        required: true
    },
    customer: {
        username: {
            type: String,
            required: true,
        },
        email: {
            type: String,
            required: true
        },
        state: {
            type: [String],
            required: true
        },
        location: {
            type: String,
            required: true
        },
        address: {
            type: String,
            required: true
        },
        pin: {
            type: String,
            required: true
        },
        phone: { type: String, required: true },
        pincode: { type: String, required: true }
    },

    items: [
        {
            text: {
                type: String,
                required: true,
            },
            weight: {
                type: String,
                required: true
            },
            price: {
                type: Number,
                required: true
            },
            quantity: {
                type: Number,
                required: true
            }
        }
    ],

    total: {
        type: Number,
        required: true
    },
    deliveryCharge: {
        type: Number,
        required: true,
        default: 0
    },
    paymentMethod: {
        type: String,
        enum: ['online', 'cod'],
        required: true,
        default: 'online'
    },
    paymentId: {
        type: String,
        required: true,
        unique: true
    },
    orderStatus: {
        type: String,
        enum: ['placed', 'cancellation_requested', 'cancelled'],
        default: 'placed'
    },
    shiprocket: {
        orderId: String,
        shipmentId: String,
        status: { type: String, enum: ['pending', 'created', 'failed', 'cancelled'], default: 'pending' },
        trackingStatus: String,
        error: String,
        cancellationError: String
    }

}, { timestamps: true });

const ordermodel = mongoose.model('order', schema);
module.exports = ordermodel;
