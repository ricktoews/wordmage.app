import { appRoutes } from './public-content/pages.mjs';
import { ALBUM_THEMES, REMOVED_THEMES } from './utils/themes';
import { useEffect, useState, useRef, useContext, useMemo, useCallback } from 'react';
import { Switch, Route, Redirect, matchPath, withRouter } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faRandom,
    faThumbsUp,
    faGlasses,
    faFolderOpen,
    faGraduationCap,
    faRetweet,
    faBook,
    faHome,
    faUser,
    faComment,
    faHistory,
    faShareNodes,
    faBars
} from '@fortawesome/free-solid-svg-icons';

import KeyCapture from './KeyCapture';
// Import WordMageContext to set Context for app.
import { WordMageContext } from './WordMageContext';
import Login from './Login';
import AssistantLink from './AssistantLink';
import { clearAuthenticatedToken } from './utils/auth';
import { ensureActiveWorkspace, createAnonymousUser, hasPendingAlbumClaim, loadUserWorkspace } from './utils/workspace';

// Import WordsInterface - data, utilities.
import WordsInterface from './utils/words-interface';

// Import components
import Hamburger from './components/Hamburger';
import ContextualHelp from './components/ContextualHelp';

import PopupAIExplain from './components/PopupAIExplain';
import Popup from './components/Popup';
import PopupListShare from './components/PopupListShare';
import UnscrambleGame from './components/UnscrambleGame';
import BrowseWords from './components/BrowseWords';
import PageMetadata from './components/PageMetadata';
import CollectivePage from './public-content/CollectivePage';
import { CollectiveContentsLink } from './public-content/PublicContent.mjs';
import LandingPage from './public-content/LandingPage';
import HeaderMock from './mock/HeaderMock';
import { PublicContent } from './public-content/PublicContent';
import Train from './components/Train';
import Albums from './components/Albums';
import WordAlbum from './components/WordAlbum';
import SharedAlbum from './components/SharedAlbum';
import ReaderNav from './components/ReaderNav';
import Random from './components/Random';
import Register from './Register';
import Profile from './Profile';
import About from './About';
import History from './components/History';
import Inbox from './components/Inbox';
import NewWords from './components/NewWords';
import { ADMIN_ID } from './config';
import { getInboxWords } from './utils/api';
import { navigatePublicLink } from './utils/public-navigation';

import './App.scss';
import './components/Reader.scss';
import './components/Workspace.scss';

const GLOBAL_THEME_CLASSES = [...ALBUM_THEMES, ...REMOVED_THEMES].map((theme) => `album-theme-global-${theme}`);
const CONTEXTUAL_HELP_HINTS = [
    {
        id: 'random-share-button-v1',
        target: '[data-contextual-help="random-share-button"]',
        title: 'Share your finds',
        text: 'Use this button to share the current collection of random words.'
    },
    {
        id: 'random-refresh-button-v1',
        target: '[data-contextual-help="random-refresh-button"]',
        title: 'Discover new words',
        text: 'Refresh the Random page whenever you want a fresh selection of words.'
    }
];

const getAlbumThemeFromStorage = () => {
    if (typeof window === 'undefined') {
        return 'classic';
    }

    const storedTheme = window.localStorage.getItem('wordmage.albumTheme');
    return ALBUM_THEMES.includes(storedTheme) ? storedTheme : 'classic';
};

const workspaceRoutes = appRoutes.filter(path => !path.startsWith('/browse') && !path.startsWith('/shared/'));

function App(props) {
    const isCollectiveCategory = matchPath(props.location.pathname, {
        path: '/collective-nouns/:categorySlug', exact: true
    });
    const isRandom = ['','/random'].includes(props.location.pathname.replace(/\/+$/, ''));
    const isEditorialLanding = ['/rare-words', '/gothic-vocabulary', '/collective-nouns'].includes(props.location.pathname.replace(/\/+$/, '')) || props.location.pathname.startsWith('/collective-nouns/');
    const [aiExplainWord, setAiExplainWord] = useState(null);
    const [showAppSharePopup, setShowAppSharePopup] = useState(false);
    const [mastheadShareConfig, setMastheadShareConfig] = useState(null);

    // Set up Context for app. WordMageContext.Provider will wrap everything.
    const [contextValue, setContextValue] = useState({ targetEl: null });
    const [authUser, setAuthUser] = useState(null);
    const [startup, setStartup] = useState(props.entryPath === undefined ? 'ready' : 'identity');
    const identityPending = startup === 'identity';
    const albumsPending = identityPending || startup === 'albums';
    const workspacePending = startup !== 'ready';
    const contextProviderValue = useMemo(() => ({ contextValue, setContextValue, authUser, setAuthUser, workspacePending }), [contextValue, setContextValue, authUser, setAuthUser, workspacePending]);
    const [activeUserId, setActiveUserId] = useState(() => {
        if (typeof window === 'undefined') {
            return null;
        }

        return localStorage.getItem('wordmage-profile-user_id') || localStorage.getItem('wordmage-anonymous-user_id');
    });
    // A single startup request also records the original entry under StrictMode.
    const started = useRef(false);
    useEffect(() => {
        if (started.current || props.entryPath === undefined) return;
        started.current = true;
        ensureActiveWorkspace({
            entryPath: props.entryPath,
            onIdentity(userId) {
                setActiveUserId(String(userId));
                setStartup('albums');
            },
            onAlbums() {
                setStartup('favorites');
            }
        }).catch(error => {
            console.error('Unable to initialize the workspace:', error);
        }).finally(() => {
            setStartup('ready');
        });
    }, [props.entryPath]);

    const hasUserWorkspace = Boolean(activeUserId);
    const isAdmin = Number(activeUserId) === ADMIN_ID;
    const [inboxWords, setInboxWords] = useState([]);
    const [inboxLoading, setInboxLoading] = useState(false);
    const [inboxError, setInboxError] = useState(null);
    const hasInboxWords = isAdmin && inboxWords.length > 0;
    const hasUnreadInboxWords = isAdmin && inboxWords.some(word =>
        Number(word.inbox) === 1 && !Number(word.inbox_read)
    );
    const handleInboxMarkedRead = useCallback(() => {
        setInboxWords(words => words.map(word => ({ ...word, inbox_read: 1 })));
    }, []);

    useEffect(() => {
        let cancelled = false;
        setInboxWords([]);
        setInboxError(null);
        setInboxLoading(isAdmin);
        if (isAdmin) {
            getInboxWords()
                .then(words => { if (!cancelled) setInboxWords(words); })
                .catch(error => {
                    if (!cancelled) setInboxError('Unable to load inbox words. Please try reloading WordMage.');
                    console.error('Error loading inbox words:', error);
                })
                .finally(() => { if (!cancelled) setInboxLoading(false); });
        }
        return () => { cancelled = true; };
    }, [isAdmin, activeUserId]);

    useEffect(() => {
        try {
            const stored = localStorage.getItem('authUser');
            if (stored) {
                setAuthUser(JSON.parse(stored));
            }
        } catch (err) {
            console.warn('Error reading authUser from localStorage', err);
        }
    }, []);

    useEffect(() => {
        const handleWorkspaceChanged = (event) => {
            const nextUserId = event?.detail?.userId || localStorage.getItem('wordmage-profile-user_id');
            setActiveUserId(nextUserId || null);
        };

        window.addEventListener('wordmage:workspaceChanged', handleWorkspaceChanged);

        return () => {
            window.removeEventListener('wordmage:workspaceChanged', handleWorkspaceChanged);
        };
    }, []);

    useEffect(() => {
        if (hasPendingAlbumClaim() && props.location.pathname !== '/login') {
            props.history.push('/login');
        }
    }, [props.history, props.location.pathname]);

    //---------------------------------------------
    const [view, setView] = useState('Random');
    const [word, setWord] = useState('');
    const [hamburgerClass, setHamburgerClass] = useState('hamburger-nav');

    const [wordShareState, setWordShareState] = useState(false);

    const hamburgerRef = useRef(null);
    const accountRef = useRef(null);
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    useEffect(() => {
        // Browse positions a prepared jump before the first paint.
        if (window.scrollY && !props.location.hash && !props.location.state?.browseJump) window.scrollTo(0, 0);
        setAccountMenuOpen(false);
    }, [props.location.pathname, props.location.hash, props.location.state?.browseJump]);

    const isMenuOpen = hamburgerClass.includes('hamburger-on');

    useEffect(() => {
        if (!isMenuOpen) return undefined;
        const handleEscape = event => {
            if (event.key === 'Escape') {
                setHamburgerClass('hamburger-nav');
                document.querySelector('[data-landing-menu-toggle]')?.focus();
            }
        };
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, [isMenuOpen]);

    const handleDocumentClicked = e => {
        // Check if clicked outside hambuger menu.
        var el = e.target;
        if (!el.closest?.('.hamburger-icon')) {
            if (!hamburgerRef.current?.contains(el)) {
                setHamburgerClass('hamburger-nav');
            }
        }
        // Close account menu if clicking outside it
        try {
            if (accountRef.current && !accountRef.current.contains(el)) {
                setAccountMenuOpen(false);
            }
        } catch (e) { }
        setContextValue({ ...contextValue, targetEl: el });
    }

    useEffect(() => {
        document.addEventListener('click', handleDocumentClicked, true);
    }, []);

    useEffect(() => {
        const syncThemeUIFromStorage = (themeOverride) => {
            const theme = themeOverride || getAlbumThemeFromStorage();

            if (typeof document !== 'undefined') {
                const { body } = document;
                body.classList.add('album-theme-global-active');
                GLOBAL_THEME_CLASSES.forEach((themeClass) => body.classList.remove(themeClass));
                body.classList.add(`album-theme-global-${theme}`);
            }
        };

        const handleAlbumThemeChanged = (event) => {
            const nextTheme = event?.detail?.theme;
            syncThemeUIFromStorage(nextTheme);
        };

        const handleStorage = (event) => {
            if (event.key === 'wordmage.albumTheme') {
                syncThemeUIFromStorage();
            }
        };

        // Re-sync on route changes so theme classes remain applied outside WordAlbum.
        syncThemeUIFromStorage();

        window.addEventListener('wordmage:albumThemeChanged', handleAlbumThemeChanged);
        window.addEventListener('storage', handleStorage);

        return () => {
            window.removeEventListener('wordmage:albumThemeChanged', handleAlbumThemeChanged);
            window.removeEventListener('storage', handleStorage);
        };
    }, [props.location.pathname]);

    const navToRandom = () => {
        var history = props.history;
        history.push('/random');
        setView('Random');
        setHamburgerClass('hamburger-nav');
    }

    const navToBrowseWords = () => {
        var history = props.history;
        history.push('/browse');
        setView('Browse');
        setHamburgerClass('hamburger-nav');
    }

    const navToUnscramble = () => {
        var history = props.history;
        history.push('/unscramble');
        setView('Solve');
        setHamburgerClass('hamburger-nav');
    }

    const navToFavoritesList = () => {
        var history = props.history;
        const albumIds = WordsInterface.getAlbumIds();
        const favoritesAlbumId = albumIds.Favorites;
        if (favoritesAlbumId) {
            history.push(`/albums/${favoritesAlbumId}`);
            setView('Favorites');
        } else {
            history.push('/albums');
            setView('Albums');
        }
        setHamburgerClass('hamburger-nav');
    }

    const navToTrain = () => {
        var history = props.history;
        history.push('/training-room');
        setView('TrainingRoom');
        setHamburgerClass('hamburger-nav');
    }

    const navToTrainingRoom = () => {
        var history = props.history;
        history.push('/training-room');
        setView('TrainingRoom');
        setHamburgerClass('hamburger-nav');
    }

    const navToCollective = () => {
        var history = props.history;
        history.push('/collective');
        setView('Collective');
        setHamburgerClass('hamburger-nav');
    }

    const navToAlbums = () => {
        var history = props.history;
        history.push('/albums');
        setView('Albums');
        setHamburgerClass('hamburger-nav');
    }
    const navToProfile = () => {
        var history = props.history;
        history.push('/settings');
        setView('Profile');
        setHamburgerClass('hamburger-nav');
    }

    const navToRegister = () => {
        var history = props.history;
        history.push('/register');
        setView('Register');
        setHamburgerClass('hamburger-nav');
    }

    const navToAbout = () => {
        var history = props.history;
        history.push('/about');
        setView('About');
        setHamburgerClass('hamburger-nav');
    }

    const navToLogin = () => {
        var history = props.history;
        history.push('/login');
        setView('Login');
        setHamburgerClass('hamburger-nav');
    }

    const navToNewWords = () => {
        props.history.push('/new-words');
        setView('NewWords');
        setHamburgerClass('hamburger-nav');
    };

    const navToHistory = () => {
        var history = props.history;
        history.push('/history');
        setView('History');
        setHamburgerClass('hamburger-nav');
    }

    const signOut = async () => {
        // Attempt to disable Google auto-select / revoke if available
        try {
            if (window.google && window.google.accounts && window.google.accounts.id) {
                // Disable auto-select for One Tap
                try { window.google.accounts.id.disableAutoSelect(); } catch (e) { }
                // Try revoke by email (best-effort)
                try { if (authUser && authUser.email) window.google.accounts.id.revoke(authUser.email, () => { }); } catch (e) { }
            }
        } catch (e) { }
        setAuthUser(null);
        try {
            localStorage.setItem('wordmage.hasAuthenticatedBefore', 'true');
            localStorage.removeItem('authUser');
            localStorage.removeItem('wordmage-profile-email');
            localStorage.removeItem('wordmage-profile-user_id');
            localStorage.removeItem('wordmage-anonymous-user_id');
            localStorage.removeItem('wordmage-anonymous-token');
            WordsInterface.setAlbumIds({});
            WordsInterface.setFavoriteWords([]);
            clearAuthenticatedToken();
            const nextUserId = await createAnonymousUser();
            await loadUserWorkspace(nextUserId);
            setActiveUserId(String(nextUserId));
            window.dispatchEvent(new CustomEvent('wordmage:workspaceChanged', {
                detail: { userId: String(nextUserId) }
            }));
            props.history.push('/random');
        } catch (e) {
            console.error('Failed to switch to anonymous workspace:', e);
        }
    }

    const toggleAccountMenu = () => {
        setAccountMenuOpen(prev => !prev);
    }

    const handleMastheadShare = () => {
        if (mastheadShareConfig?.onShare) {
            mastheadShareConfig.onShare();
            return;
        }

        setShowAppSharePopup(true);
    };

    const hamburgerClick = () => {
        console.log('hamburger clicked', hamburgerClass);
        if (hamburgerClass === 'hamburger-nav') {
            setHamburgerClass('hamburger-nav hamburger-on');
        } else {
            setHamburgerClass('hamburger-nav');
        }
    };

    const handleAIExplain = (word, definition) => {
        setAiExplainWord({ word, definition });
        console.log(`AI Explain requested for: ${word}`);
    }

    if (props.location.pathname.replace(/\/+$/, '') === '/mock') {
        return <><PageMetadata /><HeaderMock user={authUser} /></>;
    }

    return (
        <div className={`App reader-layout${isEditorialLanding ? ' editorial-layout' : ' workspace-layout'}`} onClick={event => navigatePublicLink(event, props.history)}>

            <nav ref={hamburgerRef} className={hamburgerClass} aria-label="Main navigation"
                aria-hidden={!isMenuOpen} inert={!isMenuOpen ? '' : undefined}>
                <div className="editorial-menu-heading"><span>Explore WordMage</span><button type="button" aria-label="Close navigation menu" onClick={() => setHamburgerClass('hamburger-nav')}>×</button></div>
                <ul className="editorial-menu-links">
                    {[
                        ['/', 'Random', '↝', navToRandom],
                        ['/browse', 'Browse', 'A–Z', navToBrowseWords],
                        ...(hasUserWorkspace && !albumsPending ? [
                            [WordsInterface.getAlbumIds().Favorites ? `/albums/${WordsInterface.getAlbumIds().Favorites}` : '/albums', 'Favorites', '♥', navToFavoritesList],
                            ['/albums', 'Albums', '▱', navToAlbums]
                        ] : []),
                        [null, 'discovery'],
                        ['/rare-words', 'Rare Words', 'Aa'],
                        ['/gothic-vocabulary', 'Gothic', '☾'],
                        ['/collective-nouns', 'Collective Nouns', '⋮'],
                        [null, 'workspace'],
                        ['/new-words', 'New Words', '+', navToNewWords],
                        ['/settings', 'Settings', '⚙', navToProfile],
                        ['/about', 'About', '?', navToAbout]
                    ].map(([href, label, glyph, action]) => !href ? <li key={label} role="separator" className="editorial-menu-separator" /> : <li key={label}><a href={href} data-public-link
                        aria-current={(props.location.pathname === href || (href === '/' && props.location.pathname === '/random')) ? 'page' : undefined}
                        onClick={event => { if (action && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); action(); } setHamburgerClass('hamburger-nav'); }}>
                        <span className="editorial-menu-glyph" aria-hidden="true">{glyph}</span><span>{label}</span>
                    </a></li>)}
                </ul>
            </nav>
            {isMenuOpen && <button className="editorial-menu-backdrop" type="button" aria-label="Close navigation" onClick={() => setHamburgerClass('hamburger-nav')} />}

            <header className="App-header site-masthead">
                <div className="site-masthead-inner">
                    <button type="button" className="hamburger-icon site-menu-toggle" data-landing-menu-toggle
                        aria-expanded={isMenuOpen} onClick={hamburgerClick} title="Open navigation menu" aria-label="Open navigation menu">
                        <FontAwesomeIcon icon={faBars} />
                    </button>
                    <a href="/" data-public-link className="site-wordmark" aria-label="WordMage home">
                        <svg aria-hidden="true" viewBox="0 0 40 40" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round">
                            <path d="M20 36Q13 30 2 32V12Q13 11 20 19Q27 11 38 12V32Q27 30 20 36ZM20 19V36M6 16V28Q13 27 17 31M34 16V28Q27 27 23 31" />
                            <path d="M20 1Q21 7 26 8Q21 9 20 15Q19 9 14 8Q19 7 20 1ZM8 3V9M5 6H11M31 2V8M28 5H34" />
                        </svg>
                        <span>WordMage</span>
                    </a>
                <ReaderNav albumsPending={albumsPending} key={props.location.pathname} favoritesId={WordsInterface.getAlbumIds().Favorites} />
                <div className="header-right">
                    {!isRandom && !isEditorialLanding && (
                        <button type="button" className="reader-share" onClick={handleMastheadShare}
                            title={mastheadShareConfig?.title || 'Share WordMage'}
                            aria-label={mastheadShareConfig?.ariaLabel || 'Share WordMage'}
                            disabled={mastheadShareConfig?.disabled || false}>
                            <FontAwesomeIcon icon={faShareNodes} />
                        </button>
                    )}
                    {!authUser ? (
                        <button className="header-login-btn" onClick={navToLogin} title="Log In">
                            <FontAwesomeIcon icon={faUser} />
                        </button>
                    ) : (
                        <div className="account-wrapper" ref={accountRef}>
                            <button className="account-button" onClick={toggleAccountMenu} aria-haspopup="true" aria-expanded={accountMenuOpen}>
                                {authUser.avatarUrl ? (
                                    <img className="account-avatar" src={authUser.avatarUrl} alt={authUser.name || 'Account'} />
                                ) : (
                                    <div className="account-initial">{(authUser.name || authUser.email || 'U')[0].toUpperCase()}</div>
                                )}
                                {hasUnreadInboxWords && <span className="account-inbox-dot" role="status" aria-label="Inbox has unread words" />}
                            </button>
                            {accountMenuOpen && (
                                <div className="account-menu" role="menu">
                                    {hasInboxWords && (
                                        <button className="account-menu-item" onClick={() => {
                                            setAccountMenuOpen(false);
                                            props.history.push('/inbox');
                                        }}>Inbox</button>
                                    )}
                                    <button
                                        className="account-menu-item"
                                        onClick={() => { setAccountMenuOpen(false); navToProfile(); }}
                                    >
                                        Settings
                                    </button>
                                    <button className="account-menu-item" disabled={workspacePending} onClick={() => { setAccountMenuOpen(false); signOut(); }}>Sign out</button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
                </div>
            </header>

            <ContextualHelp hints={CONTEXTUAL_HELP_HINTS} />
            <PageMetadata />

            <WordMageContext.Provider value={contextProviderValue}>
                {aiExplainWord && (
                    <Popup isVisible={true} handleBackgroundClick={() => setAiExplainWord(null)}>
                        <PopupAIExplain
                            word={aiExplainWord.word}
                            definition={aiExplainWord.definition}
                            onClose={() => setAiExplainWord(null)}
                        />
                    </Popup>
                )}

                <Popup
                    isVisible={showAppSharePopup}
                    handleBackgroundClick={() => setShowAppSharePopup(false)}
                    className="list-share-popup"
                >
                    <PopupListShare title="Share WordMage" label="WordMage" showWordListOptions={false} />
                </Popup>

                <KeyCapture>
                    <div className="app-page-content">
                        {isCollectiveCategory && <CollectiveContentsLink />}
                        <Switch>
                        {albumsPending && <Route exact path={workspaceRoutes}
                                render={() => <p role="status">Loading your workspace…</p>} />}
                        <Route exact path={['/rare-words', '/gothic-vocabulary']} render={({ location }) => (
                            <LandingPage identityPending={identityPending} appHeader key={location.pathname} page={location.pathname.replace(/\/+$/, '')} onMenuToggle={hamburgerClick} menuOpen={isMenuOpen} />
                        )} />
                        <Route exact path={['/what-to-train']} render={props => (<Train
                            onAIExplain={handleAIExplain}
                        />)} />
                        <Route exact path={['/training-room']} render={props => (<Train
                            onAIExplain={handleAIExplain}
                        />)} />
                        <Route exact path='/unscramble/:word' render={props => <UnscrambleGame />} />
                        <Route exact path='/unscramble' render={props => <UnscrambleGame />} />
                        <Route exact path="/browse/:start?" render={props => (<BrowseWords isAdmin={isAdmin} identityPending={identityPending} workspacePending={workspacePending}
                            onAIExplain={handleAIExplain}
                        />)} />
                        <Route exact path="/collective-nouns/:categorySlug?" render={({ match }) => <CollectivePage appHeader key={match.params.categorySlug || 'all'} categorySlug={match.params.categorySlug} />} />
                        <Route exact path="/collective/:start?" render={({ match }) => <Redirect to={{ pathname: '/collective-nouns', search: match.params.start ? `?${new URLSearchParams({ search: match.params.start })}` : '' }} />} />
                        <Route exact path="/shared/albums/:token" render={props => (<SharedAlbum />)} />
                        <Route exact path="/albums" render={props => (<Albums
                            key={`albums-${activeUserId || 'none'}`}
                            onAIExplain={handleAIExplain}
                        />)} />
                        <Route exact path="/albums/:id" render={props => (<WordAlbum
                            key={`album-${activeUserId || 'none'}-${props.match.params.id}`}
                            onAIExplain={handleAIExplain}
                            setMastheadShareConfig={setMastheadShareConfig}
                        />)} />
                        <Route exact path="/history" render={props => (<History />)} />
                        <Route exact path="/new-words" render={() => <NewWords onAIExplain={handleAIExplain} />} />
                        <Route exact path="/inbox" render={() => isAdmin ? (
                            <Inbox words={inboxWords} isLoading={inboxLoading} error={inboxError} onAIExplain={handleAIExplain} onMarkedRead={handleInboxMarkedRead} onWordsRefreshed={setInboxWords} />
                        ) : null} />
                        <Route exact path={['/', '/random']} render={props => (<Random identityPending={identityPending}
                            key={`random-${activeUserId || 'none'}`}
                            onAIExplain={handleAIExplain}
                        />)} />
                        <Route exact path="/connect-assistant" component={AssistantLink} />
                        <Route exact path="/settings" component={Profile} />
                        <Route exact path="/login" component={Login} />
                        <Route exact path="/register" component={Register} />
                        <Route exact path="/about" component={About} />
                        <Route render={() => <PublicContent page="/404" />} />
                    </Switch></div>
                </KeyCapture>
            </WordMageContext.Provider>

        </div >
    );
}

export default withRouter(App);
