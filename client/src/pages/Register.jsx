import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { IoMailOutline, IoLockClosedOutline, IoPersonOutline } from 'react-icons/io5';
import { useAuth } from '../context/useAuth';
import AuthLayout from '../components/AuthLayout';
import AuthField from '../components/AuthField';
import { errorMessage } from '../utils/errorMessage';

const BENEFITS = [
    'Curated Indian food data',
    'Hinglish meal logging',
    'AI-powered macro tracking',
];

const heroCard = (
    <>
        <p className="text-white font-bold text-sm mb-3">Why FuelIQ?</p>
        {BENEFITS.map((item) => (
            <div key={item} className="flex items-center gap-2 mb-2 last:mb-0">
                <div className="w-4 h-4 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                    <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                </div>
                <span className="text-xs text-text-secondary">{item}</span>
            </div>
        ))}
    </>
);

const Register = () => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const { register } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!name || !email || !password) return toast.error('Please fill all fields');
        if (password.length < 6) return toast.error('Password must be at least 6 characters');

        setLoading(true);
        try {
            await register(name, email, password);
            toast.success("Account created! Let's set up your profile.");
            navigate('/onboarding');
        } catch (error) {
            toast.error(errorMessage(error, 'Registration failed'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout
            active="/register"
            title="Create Account"
            subtitle="Free forever. No paywall surprises."
            tagline="Track the food you actually eat, in the words you actually use."
            heroCard={heroCard}
            onSubmit={handleSubmit}
            submitLabel="Create Account"
            loading={loading}
        >
            <AuthField label="Full Name" icon={IoPersonOutline} type="text" autoComplete="name"
                value={name} onChange={setName} placeholder="Your name" />
            <AuthField label="Email Address" icon={IoMailOutline} type="email" autoComplete="email"
                value={email} onChange={setEmail} placeholder="you@example.com" />
            <AuthField label="Password" icon={IoLockClosedOutline} type="password" autoComplete="new-password"
                value={password} onChange={setPassword} placeholder="Min. 6 characters" />
        </AuthLayout>
    );
};

export default Register;
