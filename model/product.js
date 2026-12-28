const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
    img: {
        type: String,
        required: true,
    },
    text: {
        type: String,
        required: true,
    },
    description: {
        type: String,
        trim: true,
        required: true
    },
    options: [
        {
            weight: {
                type: String,
                required: true
            },
            price: {
                type: Number,
                required: true
            }
        }
    ]
}, { timestamps: true });

const productmodel = mongoose.model('product', productSchema);
module.exports = productmodel;