import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';

const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();
  if (!user || !localStorage.getItem('token')) {
    return <Navigate to="/" replace />;
  }
  return children;
};

export default ProtectedRoute;
