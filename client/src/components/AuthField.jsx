import { useId, useState } from 'react';
import { IoEye, IoEyeOff } from 'react-icons/io5';

/** Labelled input with a leading icon. Password fields get a show/hide toggle. */
const AuthField = ({ label, icon: Icon, type, value, onChange, ...inputProps }) => {
    const id = useId();
    const [revealed, setRevealed] = useState(false);
    const isPassword = type === 'password';

    return (
        <div>
            <label htmlFor={id} className="block text-xs font-medium text-text-secondary mb-2">{label}</label>
            <div className="relative flex items-center">
                <div className="absolute left-4 text-text-muted">
                    <Icon size={18} />
                </div>
                <input
                    id={id}
                    type={isPassword && revealed ? 'text' : type}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className={`w-full pl-11 ${isPassword ? 'pr-12' : 'pr-4'} py-3.5 bg-surface-2 border border-white/5 rounded-xl text-sm text-text-primary placeholder-text-muted focus:border-primary/30 transition-all`}
                    {...inputProps}
                />
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setRevealed(!revealed)}
                        aria-label={revealed ? 'Hide password' : 'Show password'}
                        className="absolute right-4 text-text-muted hover:text-text-secondary transition-colors"
                    >
                        {revealed ? <IoEyeOff size={18} /> : <IoEye size={18} />}
                    </button>
                )}
            </div>
        </div>
    );
};

export default AuthField;
