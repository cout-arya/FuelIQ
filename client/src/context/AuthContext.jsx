import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import AuthContext from './authStore';
import { COLD_START_REQUEST } from '../constants';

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

    const startSession = (userData) => {
        localStorage.setItem('fueliq_user', JSON.stringify(userData));
        axios.defaults.headers.common['Authorization'] = `Bearer ${userData.token}`;
        setUser(userData);
        return userData;
    };

    const login = async (email, password) => {
        const { data } = await axios.post('/auth/login', { email, password }, COLD_START_REQUEST);
        return startSession(data);
    };

    const startDemo = async () => {
        const { data } = await axios.post('/auth/demo', {}, COLD_START_REQUEST);
        return startSession(data);
    };

    const register = async (name, email, password) => {
        const { data } = await axios.post('/auth/register', { name, email, password }, COLD_START_REQUEST);

        // Register responds with { token, user: {...} }, while login responds
        // with a flat user object. Normalise here so the rest of the app can
        // always read user.name / user.onboardingComplete.
        return startSession({
            ...(data.user || {}),
            _id: data.user?.id,
            token: data.token,
            onboardingComplete: data.user?.onboardingComplete ?? false,
        });
    };

    const updateUser = (userData) => {
        setUser((previous) => {
            const merged = { ...previous, ...userData };
            localStorage.setItem('fueliq_user', JSON.stringify(merged));
            return merged;
        });
    };

    return (
        <AuthContext.Provider value={{ user, login, startDemo, register, logout, updateUser }}>
            {children}
        </AuthContext.Provider>
    );
};
