import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import Button from './Button';

const Header = () => {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    window.speechSynthesis?.cancel();
    logout();
    navigate('/');
  };

  return (
    <header className="bg-blue-500 text-white p-4 flex justify-between items-center">
      <h1 className="text-2xl font-bold">Mentormate</h1>
      <Button onClick={handleLogout}>Logout</Button>
    </header>
  );
};

export default Header;
