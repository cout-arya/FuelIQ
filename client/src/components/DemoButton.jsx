import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/useAuth';
import { errorMessage } from '../utils/errorMessage';

/** One click into a private sample account with a week of data. */
const DemoButton = ({ className }) => {
    const { startDemo } = useAuth();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [isSlow, setIsSlow] = useState(false);

    // Explain a long wait instead of looking broken.
    useEffect(() => {
        if (!loading) return undefined;
        const timer = setTimeout(() => setIsSlow(true), 4000);
        return () => clearTimeout(timer);
    }, [loading]);

    const handleClick = async () => {
        setLoading(true);
        try {
            await startDemo();
            navigate('/home');
        } catch (error) {
            toast.error(errorMessage(error, 'Could not start the demo'));
            setLoading(false);
            setIsSlow(false);
        }
    };

    const label = isSlow ? 'Waking up the server (~30s)...' : 'Preparing your demo...';
    return (
        <button
            type="button"
            onClick={handleClick}
            disabled={loading}
            className={`flex items-center justify-center transition-all disabled:opacity-70 cursor-pointer ${className}`}
        >
            {loading ? label : 'Try the Demo'}
        </button>
    );
};

export default DemoButton;
