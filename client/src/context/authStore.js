import { createContext } from 'react';

// Kept in its own module so the provider file only exports a component
// (required for React Fast Refresh).
const AuthContext = createContext(null);

export default AuthContext;
