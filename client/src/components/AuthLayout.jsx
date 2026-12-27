import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { IoFlame, IoHardwareChipOutline } from 'react-icons/io5';
import DemoButton from './DemoButton';
import loginHero from '../assets/login_hero.png';

const fadeUp = (delay) => ({
    initial: { opacity: 0, y: 15 },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.5 },
});

const TABS = [
    { to: '/login', label: 'Sign In' },
    { to: '/register', label: 'Sign Up' },
];

/** Split-screen shell shared by Login and Register. */
const AuthLayout = ({ active, title, subtitle, tagline, heroCard, onSubmit, submitLabel, loading, children }) => (
    <div className="min-h-screen bg-surface flex">
        {/* Left Panel — Form */}
        <motion.div
            initial={{ opacity: 0, x: -40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="w-full lg:w-[48%] flex flex-col justify-center px-8 sm:px-16 lg:px-20 xl:px-28 py-12 relative z-10"
        >
            {/* Subtle ambient glow */}
            <div className="absolute top-20 -left-32 w-64 h-64 bg-primary/10 rounded-full blur-[120px] pointer-events-none" />

            {/* Logo */}
            <Link to="/" className="flex items-center gap-2.5 mb-16 w-fit">
                <div className="p-2 bg-gradient-to-br from-primary to-primary-dark rounded-xl shadow-[0_0_20px_rgba(255,107,53,0.3)]">
                    <IoFlame className="text-white" size={22} />
                </div>
                <span className="text-2xl font-black tracking-tight text-white">
                    Fuel<span className="text-primary">IQ</span>
                </span>
            </Link>

            <motion.div {...fadeUp(0.15)}>
                <h1 className="text-3xl sm:text-4xl font-bold text-white mb-2">{title}</h1>
                <p className="text-text-secondary text-sm mb-10">{subtitle}</p>
            </motion.div>

            {/* Sign In / Sign Up Toggle */}
            <motion.div
                {...fadeUp(0.2)}
                className="flex items-center gap-1 bg-surface-2 rounded-xl p-1 mb-8 w-fit border border-white/5"
            >
                {TABS.map(({ to, label }) => (
                    <Link
                        key={to}
                        to={to}
                        aria-current={active === to ? 'page' : undefined}
                        className={`px-6 py-2.5 text-sm rounded-lg transition-colors ${
                            active === to
                                ? 'bg-surface-3 text-white font-semibold shadow-sm'
                                : 'text-text-muted font-medium hover:text-text-secondary'
                        }`}
                    >
                        {label}
                    </Link>
                ))}
            </motion.div>

            <motion.form onSubmit={onSubmit} className="space-y-5" {...fadeUp(0.25)}>
                {children}
                <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 bg-gradient-to-r from-primary to-primary-dark hover:from-primary-dark hover:to-primary text-white font-semibold rounded-xl transition-all disabled:opacity-50 active:scale-[0.98] glow-primary-strong mt-1 cursor-pointer"
                >
                    {loading ? (
                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
                    ) : submitLabel}
                </button>
            </motion.form>

            <DemoButton className="w-full mt-3 py-3.5 bg-surface-2 hover:bg-surface-3 text-text-secondary text-sm font-medium rounded-xl border border-white/5" />

            <motion.p {...fadeUp(0.4)} className="text-center text-xs text-text-muted mt-12 leading-relaxed max-w-xs mx-auto">
                {tagline}
            </motion.p>
        </motion.div>

        {/* Right Panel — Hero Image */}
        <motion.div
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="hidden lg:block lg:w-[52%] relative overflow-hidden"
        >
            <img src={loginHero} alt="" className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 login-hero-overlay" />
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-primary/20 rounded-full blur-[100px] animate-neon-pulse" />

            {/* Floating card */}
            <motion.div
                animate={{ y: [-10, 10, -10] }}
                transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute bottom-24 left-12 bg-surface/80 backdrop-blur-xl rounded-2xl p-5 border border-white/10 shadow-2xl max-w-[260px]"
            >
                {heroCard}
            </motion.div>

            {/* Floating AI chip */}
            <motion.div
                animate={{ y: [10, -10, 10] }}
                transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute top-20 right-12 bg-surface/70 backdrop-blur-xl rounded-xl px-4 py-3 border border-white/10 shadow-xl flex items-center gap-2"
            >
                <IoHardwareChipOutline size={24} className="text-primary" />
                <span className="text-xs text-text-secondary font-medium">AI-Powered Insights</span>
            </motion.div>
        </motion.div>
    </div>
);

export default AuthLayout;
