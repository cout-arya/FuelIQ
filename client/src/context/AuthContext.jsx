import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import AuthContext from './authStore';

// Read the persisted session once, when the provider is created, so there is
// no "render nothing, then flip a loading flag" pass.
const readStoredUser = () => {
    try {
        return JSON.parse(localStorage.getItem('fueliq_user')) || null;
    } catch {
        localStorage.removeItem('fueliq_user');
        return null;
    }
};

const storedUser = readStoredUser();
if (storedUser?.token) {
    axios.defaults.headers.common['Authorization'] = `Bearer ${storedUser.token}`;
}

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(storedUser);
    // Session hydration is synchronous, so the app is ready immediately.
    const loading = false;

    const logout = useCallback(() => {
        localStorage.removeItem('fueliq_user');
        delete axios.defaults.headers.common['Authorization'];
        setUser(null);
    }, []);

    useEffect(() => {
        // Global 401 interceptor. `logout` is declared above (and memoised),
        // so it is initialised when this effect runs.
        const interceptor = axios.interceptors.response.use(
            (response) => response,
            (error) => {
                if (error.response && error.response.status === 401) {
                    logout();
                }
                return Promise.reject(error);
            }
        );

        return () => axios.interceptors.response.eject(interceptor);
    }, [logout]);

    const login = async (email, password) => {
        const { data } = await axios.post('/auth/login', { email, password });
        localStorage.setItem('fueliq_user', JSON.stringify(data));
        axios.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;
        setUser(data);
        return data;
    };

    const register = async (name, email, password) => {
        const { data } = await axios.post('/auth/register', { name, email, password });

        // Register responds with { token, user: {...} }, while login responds
        // with a flat user object. Normalise here so the rest of the app can
        // always read user.name / user.onboardingComplete.
        const userData = {
            ...(data.user || {}),
            _id: data.user?.id,
            token: data.token,
            onboardingComplete: data.user?.onboardingComplete ?? false,
        };

        localStorage.setItem('fueliq_user', JSON.stringify(userData));
        axios.defaults.headers.common['Authorization'] = `Bearer ${userData.token}`;
        setUser(userData);
        return userData;
    };

    const updateUser = (userData) => {
        setUser((previous) => {
            const merged = { ...previous, ...userData };
            localStorage.setItem('fueliq_user', JSON.stringify(merged));
            return merged;
        });
    };

    return (
        <AuthContext.Provider value={{ user, login, register, logout, updateUser, loading }}>
            {children}
        </AuthContext.Provider>
    );
};
