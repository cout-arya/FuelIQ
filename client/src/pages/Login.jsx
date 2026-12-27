import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { IoFlame, IoMailOutline, IoLockClosedOutline } from 'react-icons/io5';
import { useAuth } from '../context/useAuth';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import { errorMessage } from '../utils/errorMessage';

const SAMPLE_MACROS = [
    { label: 'Protein', value: '48g', color: 'text-protein' },
    { label: 'Carbs', value: '220g', color: 'text-carbs' },
    { label: 'Fats', value: '52g', color: 'text-fats' },
];

const heroCard = (
    <>
        <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 bg-gradient-to-br from-primary to-primary-dark rounded-xl flex items-center justify-center">
                <IoFlame className="text-white" size={20} />
            </div>
            <div>
                <p className="text-white font-bold text-sm">1,540 kcal</p>
                <p className="text-text-muted text-xs">Today's intake</p>
            </div>
        </div>
        <div className="flex gap-3">
            {SAMPLE_MACROS.map(({ label, value, color }) => (
                <div key={label} className="flex-1 bg-surface-3 rounded-lg px-2.5 py-2 text-center">
                    <p className={`text-xs font-bold ${color}`}>{value}</p>
                    <p className="text-[10px] text-text-muted">{label}</p>
                </div>
            ))}
        </div>
    </>
);

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const { login } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!email || !password) return toast.error('Please fill all fields');

        setLoading(true);
        try {
            const data = await login(email, password);
            toast.success('Welcome back!');
            navigate(data.onboardingComplete ? '/home' : '/onboarding');
        } catch (error) {
            toast.error(errorMessage(error, 'Invalid credentials'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout
            active="/login"
            title="Welcome Back"
            subtitle="Welcome back, please enter your details"
            tagline="Log in to your dashboard, track your macros, and crush your goals."
            heroCard={heroCard}
            onSubmit={handleSubmit}
            submitLabel="Continue"
            loading={loading}
        >
            <AuthField label="Email Address" icon={IoMailOutline} type="email" autoComplete="email"
                value={email} onChange={setEmail} placeholder="you@example.com" />
            <AuthField label="Password" icon={IoLockClosedOutline} type="password" autoComplete="current-password"
                value={password} onChange={setPassword} placeholder="••••••••" />
        </AuthLayout>
    );
};

export default Login;
