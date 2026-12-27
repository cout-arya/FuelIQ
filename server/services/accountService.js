const User = require('../models/User');
const MealLog = require('../models/MealLog');
const MealPlan = require('../models/MealPlan');
const WeightLog = require('../models/WeightLog');

/** Permanently delete users and everything they own. */
const deleteUsers = async (ids) => {
    const owned = { userId: { $in: ids } };
    await Promise.all([MealLog, MealPlan, WeightLog].map((model) => model.deleteMany(owned)));
    // Last, so a failure above leaves accounts whose deletion can be retried.
    await User.deleteMany({ _id: { $in: ids } });
};

module.exports = { deleteUsers };
