import type { ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import type { SafeUserProfile } from "../auth/auth";
import type { Locale } from "../i18n";
import { getCopy, roleLabel } from "../i18n";
import { GlobalSearch } from "./GlobalSearch";

type AppShellProps = {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  user: SafeUserProfile;
  onLogout: () => Promise<void>;
  children: ReactNode;
};

export function AppShell({
  locale,
  onLocaleChange,
  user,
  onLogout,
  children,
}: AppShellProps) {
  const copy = getCopy(locale);
  const homePath = "/tenders";
  const navigate = useNavigate();
  const { pathname, key } = useLocation();
  // The first page of a session has nothing to go back to, so go to the tender list.
  const goBack = () => {
    if (key === "default") navigate(homePath);
    else navigate(-1);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to={homePath} aria-label="Freight Desk home">
          Slinkert &amp; Aarøe
        </NavLink>
        <PrimaryNav copy={copy} role={user.role} />
        {user.role === "carrier" ? null : <GlobalSearch copy={copy} />}
        <fieldset className="language-switch">
          <legend className="sr-only">{copy.language}</legend>
          <button
            className={locale === "da" ? "language active" : "language"}
            type="button"
            onClick={() => onLocaleChange("da")}
          >
            DA
          </button>
          <button
            className={locale === "en" ? "language active" : "language"}
            type="button"
            onClick={() => onLocaleChange("en")}
          >
            EN
          </button>
        </fieldset>
        <div className="session-label">
          <span>
            {copy.loggedInAs} {user.displayName} · {roleLabel(copy, user.role)}
          </span>
          <button
            className="session-link"
            type="button"
            onClick={() => void onLogout()}
          >
            {copy.logOut}
          </button>
        </div>
      </header>
      {user.role === "master" && user.storageMode === "local" ? (
        <div className="storage-mode-banner" role="status">
          {copy.localStorageActive}
        </div>
      ) : null}
      {pathname === homePath ? null : (
        <button className="back-button" type="button" onClick={goBack}>
          ← {copy.back}
        </button>
      )}
      <main>{children}</main>
    </div>
  );
}

function PrimaryNav({
  copy,
  role,
}: {
  copy: ReturnType<typeof getCopy>;
  role: SafeUserProfile["role"];
}) {
  return (
    <nav className="primary-nav" aria-label={copy.primaryNavigation}>
      <NavLink className="nav-link" to="/tenders">
        {copy.tenders}
      </NavLink>
      {role !== "carrier" ? (
        <NavLink className="nav-link" to="/upload">
          {copy.upload}
        </NavLink>
      ) : null}
      {role !== "carrier" ? (
        <NavLink className="nav-link" to="/files">
          {copy.files}
        </NavLink>
      ) : null}
      {role !== "carrier" ? (
        <NavLink className="nav-link" to="/compare">
          {copy.compare}
        </NavLink>
      ) : null}
      {role === "master" ? (
        <NavLink className="nav-link" to="/admin">
          {copy.usersAdmin}
        </NavLink>
      ) : null}
    </nav>
  );
}
