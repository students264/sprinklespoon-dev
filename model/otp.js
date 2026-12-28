const mongoose = require('mongoose')

const otpSchema = new mongoose.Schema({
    otp: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true
    },
    phone: {
        type: String,
        required: true
    },
    pendingUser: {
        username: { type: String, required: true },
        email: { type: String, required: true },
        phone: { type: String, required: true },
        state: { type: [String], required: true },
        location: { type: String, required: true },
        Address: { type: String, required: true },
        PIN: { type: String, required: true }
    },
    createdAt: {
        type: Date,
        default: Date.now,
        expires: 300
    }
})

const otpmodel = mongoose.model('otp', otpSchema)
module.exports = otpmodel