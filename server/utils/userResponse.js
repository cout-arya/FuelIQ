/** The one shape every endpoint uses to describe the signed-in user. */
const toUserResponse = (user) => ({
    _id: user._id,
    name: user.name,
    email: user.email,
    profile: user.profile,
    onboardingComplete: user.onboardingComplete,
    streak: user.getCurrentStreak(),
    tdee: user.tdee,
    macroTargets: user.getMacroTargets(),
});

module.exports = toUserResponse;
