const mongoose = require('mongoose');

const cardSchema = new mongoose.Schema({
    productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'product',
        required: true
    },
    guestid:{
        type: String,
    },
    userid:{
        type: String,
    },
    img: {
        type: String,
        required: true,
    },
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
    quantity:{
        type: Number,
        required: true
    },
    GST : {
        type: String,
        required:true
    },
    Total: {
        type:Number,
        required:true
    },
    createdAt: { 
    type: Date, 
    default: Date.now, 
    expires: 43200
  }
}, { timestamps: true });

const Cardmodel = mongoose.model('Card', cardSchema);
module.exports = Cardmodel;