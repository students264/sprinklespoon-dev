const Cardmodel = require('./model/card');
async function prodmiddleware(req, res, next) {
    try {
        const userId = req.cookies.userId;
        console.log(userId)
        if (userId) {
            const count = await Cardmodel.countDocuments({ userid: userId });
            res.locals.count = count;
        } else {
            res.locals.count = 0;
        }

        next();
    } catch (err) {
        console.error(err);
        res.locals.count = 0;
        next();
    }
}
module.exports={
    prodmiddleware,
}