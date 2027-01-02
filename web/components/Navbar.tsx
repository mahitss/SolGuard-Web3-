import { Badge } from '../components/ui/Badge';
import { Avatar } from '../components/ui/Avatar';

type NavbarProps = {
  user?: { name: string; email: string; role: string } | null;
  onLogout?: () => void;
  onLogin?: () => void;
  onToggleTheme?: () => void;
};

export function Navbar({ user, onLogout, onLogin, onToggleTheme }: NavbarProps) {
  return (
    <nav className="sg-navbar">
      <div className="sg-container">
        <div className="sg-navbar-content">
          <div className="sg-navbar-brand">
            <a href="/" className="sg-navbar-brand-link">
              <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <rect width="32" height="32" rx="7" fill="#111111" />
                <path
                  d="M16 5.5l8.25 3.3v5.5c0 4.9-3.1 8.35-8.25 10.95-5.15-2.6-8.25-6.05-8.25-10.95v-5.5L16 5.5z"
                  fill="none"
                  stroke="#ffffff"
                  stroke-width="1.8"
                  stroke-linejoin="round"
                />
                <path
                  d="M12.2 16.1l2.5 2.5 5-5.1"
                  fill="none"
                  stroke="#ffffff"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span className="sg-navbar-brand-text">SolGuard</span>
            </a>
          </div>

          <div className="sg-navbar-links">
            <a href="/" className="sg-nav-link sg-nav-link-active">
              Dashboard
            </a>
            <a href="/simulator" className="sg-nav-link">
              Simulator
            </a>
            <a href="/docs" className="sg-nav-link">
              Docs
            </a>
          </div>

          <div className="sg-navbar-actions">
            <button
              type="button"
              onClick={onToggleTheme}
              className="sg-btn-ghost"
              aria-label="Toggle theme"
            >
              <span aria-hidden>🌙</span>
            </button>
            {user ? (
              <>
                <div className="hidden md:flex sg-navbar-user">
                  <Avatar size="sm" />
                  <div className="sg-navbar-user-info">
                    <div className="sg-navbar-user-name">{user.name}</div>
                    <div className="sg-navbar-user-email">{user.email}</div>
                    <Badge variant="neutral" className="text-[10px]">
                      {user.role}
                    </Badge>
                  </div>
                </div>
                <button type="button" onClick={onLogout} className="sg-btn sg-btn-danger sg-btn-sm">
                  Sign out
                </button>
              </>
            ) : (
              <button type="button" onClick={onLogin} className="sg-btn sg-btn-primary sg-btn-sm">
                Sign in
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
