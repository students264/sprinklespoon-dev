const mongoose = require('mongoose')
const userSchema = new mongoose.Schema({
    username : {
        type:String,
        required:true,
    },
    email : {
        type : String,
        required : true,
        unique : true
    },
    phone : {
        type : String,
        required : true
    },
    state : {
        type : [String],
        required : true,
    },
    location : {
        type : String,
        required : true,
    },
    Address : {
        type : String,
        required : true
    },
    PIN: {
        type : String,
        required:true
    },
    pincode: { type: String },
    sessionExpiresAt: {
        type: Date,
        required: true
    }
},{timestamps:true})

userSchema.index({ sessionExpiresAt: 1 }, { expireAfterSeconds: 0 })

const usermodel = new mongoose.model('customer',userSchema)
module.exports=usermodel
