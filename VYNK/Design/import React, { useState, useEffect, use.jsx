import React, { useState, useEffect, useRef, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  signInWithCustomToken, 
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  updateDoc, 
  deleteDoc, 
  collection, 
  onSnapshot, 
  query, 
  addDoc, 
  serverTimestamp,
  increment
} from 'firebase/firestore';
import { 
  Home, 
  Search, 
  PlusSquare, 
  Heart, 
  MessageCircle, 
  User, 
  Settings as SettingsIcon, 
  Bell, 
  LogOut, 
  MoreHorizontal, 
  Image as ImageIcon, 
  Send,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Globe,
  Trash2,
  X
} from 'lucide-react';

const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'vynk-default';

// --- Utility Functions ---
const formatTime = (timestamp) => {
  if (!timestamp) return 'Just now';
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const diff = Math.floor((new Date() - date) / 1000);
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return date.toLocaleDateString();
};

const getChatId = (uid1, uid2) => {
  return [uid1, uid2].sort().join('_');
};

export default function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [view, setView] = useState('feed'); // feed, profile, other-profile, post-detail, messages, notifications, settings, auth
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [selectedChatId, setSelectedChatId] = useState(null);
  
  const [posts, setPosts] = useState([]);
  const [follows, setFollows] = useState([]); // List of user IDs current user follows
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [authMode, setAuthMode] = useState('login'); // login, register

  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          // Standard check for existing session
        }
      } catch (err) {
        console.error("Auth init error:", err);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      if (u) {
        // Fetch or create profile
        const userDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', u.uid);
        const userDoc = await getDoc(userDocRef);
        
        if (userDoc.exists()) {
          setProfile(userDoc.data());
        } else {
          // New profile setup for anonymous or fresh users
          const newProfile = {
            uid: u.uid,
            username: u.email ? u.email.split('@')[0] : `user_${u.uid.slice(0, 5)}`,
            bio: 'Welcome to my vynk profile!',
            avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.uid}`,
            isPrivate: false,
            followersCount: 0,
            followingCount: 0,
            postsCount: 0,
            createdAt: serverTimestamp()
          };
          await setDoc(userDocRef, newProfile);
          setProfile(newProfile);
        }
        setUser(u);
        setView('feed');
      } else {
        setUser(null);
        setProfile(null);
        setView('auth');
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    // Listen to ALL posts (Filtering done in memory per Rule 2)
    const postsQuery = collection(db, 'artifacts', appId, 'public', 'data', 'posts');
    const unsubPosts = onSnapshot(postsQuery, (snapshot) => {
      const p = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPosts(p.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)));
    }, (err) => console.error("Posts listener error:", err));

    // Listen to following list
    const followsQuery = collection(db, 'artifacts', appId, 'public', 'data', 'follows');
    const unsubFollows = onSnapshot(followsQuery, (snapshot) => {
      const f = snapshot.docs
        .filter(doc => doc.id.startsWith(`${user.uid}__`))
        .map(doc => doc.id.split('__')[1]);
      setFollows(f);
    });

    // Listen to notifications
    const notifsQuery = collection(db, 'artifacts', appId, 'public', 'data', 'notifications', user.uid, 'items');
    const unsubNotifs = onSnapshot(notifsQuery, (snapshot) => {
      const n = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setNotifications(n.sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)));
    });

    return () => {
      unsubPosts();
      unsubFollows();
      unsubNotifs();
    };
  }, [user]);

  // --- Handlers ---
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    const email = e.target.email.value;
    const password = e.target.password.value;
    
    try {
      if (authMode === 'register') {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const createPost = async (content, imageUrl = '') => {
    if (!content && !imageUrl) return;
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'posts'), {
        authorId: user.uid,
        authorUsername: profile.username,
        authorAvatar: profile.avatar,
        content,
        imageUrl,
        timestamp: serverTimestamp(),
        likesCount: 0,
        commentsCount: 0
      });
      // Increment post count
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), {
        postsCount: increment(1)
      });
    } catch (err) {
      console.error("Post creation error:", err);
    }
  };

  const toggleFollow = async (targetId) => {
    if (targetId === user.uid) return;
    const followId = `${user.uid}__${targetId}`;
    const followDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'follows', followId);
    const isFollowing = follows.includes(targetId);

    if (isFollowing) {
      await deleteDoc(followDocRef);
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), { followingCount: increment(-1) });
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', targetId), { followersCount: increment(-1) });
    } else {
      await setDoc(followDocRef, { followerId: user.uid, followingId: targetId, timestamp: serverTimestamp() });
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), { followingCount: increment(1) });
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', targetId), { followersCount: increment(1) });
      
      // Notify
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'notifications', targetId, 'items'), {
        type: 'follow',
        fromId: user.uid,
        fromUsername: profile.username,
        timestamp: serverTimestamp(),
        read: false
      });
    }
  };

  const toggleLike = async (postId, authorId) => {
    const likeId = `${postId}__${user.uid}`;
    const likeDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'likes', likeId);
    const likeDoc = await getDoc(likeDocRef);

    if (likeDoc.exists()) {
      await deleteDoc(likeDocRef);
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'posts', postId), { likesCount: increment(-1) });
    } else {
      await setDoc(likeDocRef, { userId: user.uid, timestamp: serverTimestamp() });
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'posts', postId), { likesCount: increment(1) });
      
      if (authorId !== user.uid) {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'notifications', authorId, 'items'), {
          type: 'like',
          fromId: user.uid,
          fromUsername: profile.username,
          postId,
          timestamp: serverTimestamp(),
          read: false
        });
      }
    }
  };

  if (loading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-white">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col md:flex-row">
      {/* Auth Screen */}
      {view === 'auth' && (
        <AuthScreen 
          authMode={authMode} 
          setAuthMode={setAuthMode} 
          handleAuth={handleAuth} 
          error={authError}
          anonymousLogin={async () => await signInAnonymously(auth)}
        />
      )}

      {/* Main Layout */}
      {user && view !== 'auth' && (
        <>
          {/* Mobile Header */}
          <header className="md:hidden flex items-center justify-between px-4 py-3 bg-white border-b sticky top-0 z-50">
            <h1 className="text-2xl font-bold text-indigo-600 tracking-tighter">vynk</h1>
            <button onClick={() => setView('notifications')} className="relative">
              <Bell className="w-6 h-6 text-gray-700" />
              {notifications.some(n => !n.read) && <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full" />}
            </button>
          </header>

          {/* Sidebar Navigation */}
          <nav className="hidden md:flex flex-col w-64 bg-white border-r h-screen sticky top-0 p-6 space-y-8">
            <h1 className="text-3xl font-extrabold text-indigo-600">vynk</h1>
            <div className="space-y-4 flex-1">
              <NavItem icon={<Home />} label="Home" active={view === 'feed'} onClick={() => setView('feed')} />
              <NavItem icon={<Bell />} label="Notifications" active={view === 'notifications'} onClick={() => setView('notifications')} badge={notifications.filter(n => !n.read).length} />
              <NavItem icon={<MessageCircle />} label="Messages" active={view === 'messages'} onClick={() => setView('messages')} />
              <NavItem icon={<User />} label="Profile" active={view === 'profile'} onClick={() => { setView('profile'); setSelectedUserId(user.uid); }} />
              <NavItem icon={<SettingsIcon />} label="Settings" active={view === 'settings'} onClick={() => setView('settings')} />
            </div>
            <button 
              onClick={() => signOut(auth)}
              className="flex items-center space-x-3 text-red-500 hover:bg-red-50 p-3 rounded-xl transition-colors"
            >
              <LogOut className="w-6 h-6" />
              <span className="font-medium">Logout</span>
            </button>
          </nav>

          {/* Main Content Area */}
          <main className="flex-1 max-w-2xl mx-auto w-full pb-20 md:pb-0">
            {view === 'feed' && <Feed posts={posts} follows={follows} user={user} onUserClick={(uid) => { setSelectedUserId(uid); setView('other-profile'); }} onLike={toggleLike} onCreate={createPost} />}
            {view === 'profile' && <ProfilePage userId={user.uid} isSelf={true} posts={posts} setView={setView} setSelectedUserId={setSelectedUserId} />}
            {view === 'other-profile' && <ProfilePage userId={selectedUserId} isSelf={selectedUserId === user.uid} posts={posts} follows={follows} toggleFollow={toggleFollow} setView={setView} user={user} setSelectedUserId={setSelectedUserId} />}
            {view === 'notifications' && <NotificationsPage notifications={notifications} appId={appId} userId={user.uid} />}
            {view === 'messages' && <MessagesPage user={user} profile={profile} selectedChatId={selectedChatId} setSelectedChatId={setSelectedChatId} />}
            {view === 'settings' && <SettingsPage user={user} profile={profile} setProfile={setProfile} />}
          </main>

          {/* Mobile Navigation */}
          <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t flex justify-around items-center h-16 px-4 z-50">
            <button onClick={() => setView('feed')}><Home className={view === 'feed' ? 'text-indigo-600' : 'text-gray-400'} /></button>
            <button onClick={() => setView('messages')}><MessageCircle className={view === 'messages' ? 'text-indigo-600' : 'text-gray-400'} /></button>
            <button onClick={() => setView('feed')} className="bg-indigo-600 p-2 rounded-xl -mt-8 shadow-lg"><PlusSquare className="text-white" /></button>
            <button onClick={() => setView('notifications')}><Bell className={view === 'notifications' ? 'text-indigo-600' : 'text-gray-400'} /></button>
            <button onClick={() => { setView('profile'); setSelectedUserId(user.uid); }}><User className={view === 'profile' ? 'text-indigo-600' : 'text-gray-400'} /></button>
          </nav>
        </>
      )}
    </div>
  );
}

// --- Subcomponents ---

function AuthScreen({ authMode, setAuthMode, handleAuth, error, anonymousLogin }) {
  return (
    <div className="flex-1 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl shadow-xl p-8 space-y-6">
        <div className="text-center">
          <h2 className="text-4xl font-bold text-indigo-600 tracking-tight">vynk</h2>
          <p className="text-gray-500 mt-2">Connect with your world.</p>
        </div>
        
        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Email</label>
            <input name="email" type="email" required className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 outline-none" placeholder="you@example.com" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Password</label>
            <input name="password" type="password" required className="mt-1 w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 outline-none" placeholder="••••••••" />
          </div>
          {error && <p className="text-red-500 text-sm">{error}</p>}
          <button type="submit" className="w-full bg-indigo-600 text-white font-bold py-3 rounded-xl hover:bg-indigo-700 transition-colors">
            {authMode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="relative">
          <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200"></div></div>
          <div className="relative flex justify-center text-sm"><span className="px-2 bg-white text-gray-500">Or</span></div>
        </div>

        <button 
          onClick={anonymousLogin}
          className="w-full border border-gray-200 text-gray-700 font-medium py-3 rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center space-x-2"
        >
          <User className="w-5 h-5" />
          <span>Continue as Guest</span>
        </button>

        <p className="text-center text-sm text-gray-600">
          {authMode === 'login' ? "Don't have an account?" : "Already have an account?"}{' '}
          <button 
            onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
            className="text-indigo-600 font-bold hover:underline"
          >
            {authMode === 'login' ? 'Sign Up' : 'Sign In'}
          </button>
        </p>
      </div>
    </div>
  );
}

function NavItem({ icon, label, active, onClick, badge }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center justify-between p-3 rounded-xl transition-all ${active ? 'bg-indigo-50 text-indigo-600' : 'text-gray-600 hover:bg-gray-100'}`}
    >
      <div className="flex items-center space-x-3">
        {React.cloneElement(icon, { className: 'w-6 h-6' })}
        <span className="font-semibold text-lg">{label}</span>
      </div>
      {badge > 0 && <span className="bg-red-500 text-white text-xs px-2 py-1 rounded-full">{badge}</span>}
    </button>
  );
}

function Feed({ posts, follows, user, onUserClick, onLike, onCreate }) {
  const [newPost, setNewPost] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [showCreator, setShowCreator] = useState(false);

  // Logic for infinite scroll simulation: display only followed posts (or all if following none)
  const feedPosts = useMemo(() => {
    if (follows.length === 0) return posts; // Discover mode
    return posts.filter(p => follows.includes(p.authorId) || p.authorId === user.uid);
  }, [posts, follows, user]);

  return (
    <div className="space-y-6 md:pt-6">
      <div className="bg-white md:rounded-2xl border p-4 shadow-sm">
        <div className="flex items-center space-x-4">
          <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold">
            {user.email?.[0]?.toUpperCase() || 'U'}
          </div>
          <button 
            onClick={() => setShowCreator(true)}
            className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-500 text-left px-4 py-2.5 rounded-full transition-colors"
          >
            What's on your mind?
          </button>
        </div>
      </div>

      {showCreator && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-bold">Create Post</h3>
              <button onClick={() => setShowCreator(false)}><X className="w-6 h-6" /></button>
            </div>
            <textarea 
              className="w-full h-40 p-4 border rounded-2xl resize-none focus:ring-2 focus:ring-indigo-500 outline-none"
              placeholder="What's happening?"
              value={newPost}
              onChange={(e) => setNewPost(e.target.value)}
            />
            <div className="flex items-center space-x-2 border rounded-xl p-2 bg-gray-50">
              <ImageIcon className="w-5 h-5 text-gray-400" />
              <input 
                type="text" 
                placeholder="Image URL (optional)" 
                className="bg-transparent flex-1 outline-none text-sm"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
            </div>
            <button 
              onClick={() => { onCreate(newPost, imageUrl); setNewPost(''); setImageUrl(''); setShowCreator(false); }}
              className="w-full bg-indigo-600 text-white font-bold py-3 rounded-xl disabled:opacity-50"
              disabled={!newPost && !imageUrl}
            >
              Post
            </button>
          </div>
        </div>
      )}

      {feedPosts.length === 0 ? (
        <div className="text-center py-20 px-6">
          <div className="bg-indigo-50 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4">
            <PlusSquare className="w-10 h-10 text-indigo-600" />
          </div>
          <h3 className="text-xl font-bold">Your feed is empty</h3>
          <p className="text-gray-500 mt-2">Follow users to see their latest moments here.</p>
        </div>
      ) : (
        feedPosts.map(post => (
          <PostCard key={post.id} post={post} onLike={onLike} onUserClick={onUserClick} currentUserId={user.uid} />
        ))
      )}
    </div>
  );
}

function PostCard({ post, onLike, onUserClick, currentUserId }) {
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');

  useEffect(() => {
    if (showComments) {
      const q = collection(db, 'artifacts', appId, 'public', 'data', 'comments');
      const unsub = onSnapshot(q, (snapshot) => {
        const c = snapshot.docs
          .map(doc => ({ id: doc.id, ...doc.data() }))
          .filter(c => c.postId === post.id)
          .sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
        setComments(c);
      });
      return () => unsub();
    }
  }, [showComments, post.id]);

  const postComment = async () => {
    if (!newComment.trim()) return;
    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'comments'), {
      postId: post.id,
      userId: currentUserId,
      text: newComment,
      timestamp: serverTimestamp()
    });
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'posts', post.id), {
      commentsCount: increment(1)
    });
    setNewComment('');
  };

  return (
    <div className="bg-white md:rounded-2xl border shadow-sm overflow-hidden animate-in fade-in duration-500">
      <div className="p-4 flex items-center justify-between">
        <div className="flex items-center space-x-3 cursor-pointer" onClick={() => onUserClick(post.authorId)}>
          <img src={post.authorAvatar} className="w-10 h-10 rounded-full bg-gray-100" alt="avatar" />
          <div>
            <h4 className="font-bold hover:underline">@{post.authorUsername}</h4>
            <p className="text-xs text-gray-400">{formatTime(post.timestamp)}</p>
          </div>
        </div>
        <button className="text-gray-400 hover:text-gray-600"><MoreHorizontal /></button>
      </div>
      
      <div className="px-4 pb-3">
        <p className="text-gray-800 whitespace-pre-wrap">{post.content}</p>
      </div>

      {post.imageUrl && (
        <img src={post.imageUrl} className="w-full h-auto max-h-[500px] object-cover bg-gray-100 border-y" alt="post" />
      )}

      <div className="p-3 flex items-center space-x-6">
        <button onClick={() => onLike(post.id, post.authorId)} className="flex items-center space-x-1.5 group">
          <Heart className="w-6 h-6 text-gray-600 group-hover:text-red-500 transition-colors" />
          <span className="text-sm font-semibold text-gray-600">{post.likesCount || 0}</span>
        </button>
        <button onClick={() => setShowComments(!showComments)} className="flex items-center space-x-1.5 group">
          <MessageCircle className="w-6 h-6 text-gray-600 group-hover:text-indigo-600 transition-colors" />
          <span className="text-sm font-semibold text-gray-600">{post.commentsCount || 0}</span>
        </button>
      </div>

      {showComments && (
        <div className="px-4 pb-4 border-t pt-4 bg-gray-50/50">
          <div className="flex items-center space-x-2 mb-4">
            <input 
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Write a comment..." 
              className="flex-1 bg-white border px-4 py-2 rounded-full text-sm outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <button onClick={postComment} className="text-indigo-600 p-2"><Send className="w-5 h-5" /></button>
          </div>
          <div className="space-y-4 max-h-60 overflow-y-auto pr-2">
            {comments.map(c => (
              <div key={c.id} className="flex space-x-2">
                <div className="bg-white p-2.5 rounded-2xl border shadow-sm flex-1">
                  <div className="flex justify-between">
                    <span className="text-xs font-bold text-gray-500">User</span>
                    <span className="text-[10px] text-gray-400">{formatTime(c.timestamp)}</span>
                  </div>
                  <p className="text-sm text-gray-700">{c.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ProfilePage({ userId, isSelf, posts, follows, toggleFollow, setView, user, setSelectedUserId }) {
  const [profileData, setProfileData] = useState(null);
  const [userPosts, setUserPosts] = useState([]);

  useEffect(() => {
    const fetchProfile = async () => {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', userId);
      const snap = await getDoc(docRef);
      if (snap.exists()) setProfileData(snap.data());
    };
    fetchProfile();
    setUserPosts(posts.filter(p => p.authorId === userId));
  }, [userId, posts]);

  if (!profileData) return <div className="p-8 text-center">Loading profile...</div>;

  const isFollowing = follows?.includes(userId);

  return (
    <div className="space-y-6 md:pt-6">
      {/* Header Profile */}
      <div className="bg-white md:rounded-3xl border shadow-sm overflow-hidden">
        <div className="h-32 bg-indigo-600 relative">
          <button onClick={() => setView('feed')} className="absolute top-4 left-4 bg-white/20 backdrop-blur-md p-2 rounded-full text-white">
            <ArrowLeft className="w-6 h-6" />
          </button>
        </div>
        <div className="px-6 pb-6 relative">
          <div className="flex justify-between items-end -mt-12">
            <img src={profileData.avatar} className="w-24 h-24 rounded-3xl border-4 border-white bg-gray-100 shadow-lg" alt="avatar" />
            <div className="pb-2 flex space-x-2">
              {isSelf ? (
                <button 
                  onClick={() => setView('settings')}
                  className="px-6 py-2 bg-gray-100 font-bold rounded-xl hover:bg-gray-200 transition-colors"
                >
                  Edit Profile
                </button>
              ) : (
                <>
                  <button 
                    onClick={() => setView('messages')} 
                    className="p-2.5 bg-gray-100 rounded-xl hover:bg-gray-200"
                  >
                    <MessageCircle className="w-6 h-6" />
                  </button>
                  <button 
                    onClick={() => toggleFollow(userId)}
                    className={`px-6 py-2 font-bold rounded-xl transition-all ${isFollowing ? 'bg-gray-100 text-gray-700' : 'bg-indigo-600 text-white shadow-lg shadow-indigo-200'}`}
                  >
                    {isFollowing ? 'Unfollow' : 'Follow'}
                  </button>
                </>
              )}
            </div>
          </div>
          
          <div className="mt-4">
            <div className="flex items-center space-x-2">
              <h2 className="text-2xl font-black">@{profileData.username}</h2>
              <CheckCircle2 className="w-5 h-5 text-indigo-600" />
            </div>
            <p className="text-gray-600 mt-1">{profileData.bio}</p>
          </div>

          <div className="flex space-x-8 mt-6">
            <Stat label="Posts" count={profileData.postsCount || 0} />
            <Stat label="Followers" count={profileData.followersCount || 0} />
            <Stat label="Following" count={profileData.followingCount || 0} />
          </div>
        </div>
      </div>

      {/* Grid vs List Toggles (Simplified to List) */}
      <div className="space-y-4 pb-10">
        <h3 className="text-lg font-bold px-4 md:px-0">Posts</h3>
        {profileData.isPrivate && !isSelf && !isFollowing ? (
          <div className="bg-white rounded-3xl p-12 text-center border">
            <Lock className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h4 className="font-bold text-xl">This Account is Private</h4>
            <p className="text-gray-500 mt-2">Follow this account to see their photos and videos.</p>
          </div>
        ) : (
          userPosts.map(post => (
            <PostCard key={post.id} post={post} onLike={() => {}} onUserClick={setSelectedUserId} currentUserId={userId} />
          ))
        )}
      </div>
    </div>
  );
}

function Stat({ label, count }) {
  return (
    <div>
      <div className="text-xl font-black">{count}</div>
      <div className="text-sm text-gray-500 uppercase tracking-wider">{label}</div>
    </div>
  );
}

function NotificationsPage({ notifications, appId, userId }) {
  const markAsRead = async (notifId) => {
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'notifications', userId, 'items', notifId);
    await updateDoc(docRef, { read: true });
  };

  return (
    <div className="space-y-1 md:pt-6">
      <h2 className="text-2xl font-black px-4 mb-4">Notifications</h2>
      {notifications.length === 0 ? (
        <div className="text-center py-20 text-gray-400">No notifications yet.</div>
      ) : (
        notifications.map(n => (
          <div 
            key={n.id} 
            onClick={() => markAsRead(n.id)}
            className={`flex items-center p-4 space-x-4 transition-colors cursor-pointer ${n.read ? 'bg-white opacity-60' : 'bg-indigo-50 border-l-4 border-indigo-600'}`}
          >
            <div className="w-12 h-12 rounded-full bg-gray-200 flex-shrink-0 flex items-center justify-center">
              {n.type === 'follow' ? <User className="text-indigo-600" /> : <Heart className="text-red-500" />}
            </div>
            <div className="flex-1">
              <p className="text-sm">
                <span className="font-bold">@{n.fromUsername}</span>{' '}
                {n.type === 'follow' ? 'started following you.' : 'liked your post.'}
              </p>
              <p className="text-xs text-gray-400 mt-1">{formatTime(n.timestamp)}</p>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function MessagesPage({ user, profile, selectedChatId, setSelectedChatId }) {
  const [chats, setChats] = useState([]);
  const [activeMessages, setActiveMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const scrollRef = useRef();

  // Listen to chats involving current user
  useEffect(() => {
    const q = collection(db, 'artifacts', appId, 'public', 'data', 'chats');
    const unsub = onSnapshot(q, (snapshot) => {
      const allChats = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const userChats = allChats.filter(c => c.participants?.includes(user.uid));
      setChats(userChats);
    });
    return () => unsub();
  }, [user.uid]);

  // Listen to messages in active chat
  useEffect(() => {
    if (selectedChatId) {
      const q = collection(db, 'artifacts', appId, 'public', 'data', 'chats', selectedChatId, 'messages');
      const unsub = onSnapshot(q, (snapshot) => {
        const msgs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setActiveMessages(msgs.sort((a, b) => (a.timestamp?.seconds || 0) - (b.timestamp?.seconds || 0)));
        setTimeout(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      });
      return () => unsub();
    }
  }, [selectedChatId]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedChatId) return;

    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'chats', selectedChatId, 'messages'), {
      senderId: user.uid,
      senderUsername: profile.username,
      text: newMessage,
      timestamp: serverTimestamp()
    });
    
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'chats', selectedChatId), {
      lastMessage: newMessage,
      lastTimestamp: serverTimestamp()
    });

    setNewMessage('');
  };

  return (
    <div className="h-[calc(100vh-64px)] md:h-screen flex flex-col md:pt-6">
      {selectedChatId ? (
        <div className="flex-1 flex flex-col bg-white md:rounded-t-3xl border shadow-sm overflow-hidden">
          <div className="p-4 border-b flex items-center space-x-4">
            <button onClick={() => setSelectedChatId(null)}><ArrowLeft /></button>
            <h3 className="font-bold">Chat</h3>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {activeMessages.map(m => (
              <div key={m.id} className={`flex ${m.senderId === user.uid ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[70%] p-3 rounded-2xl ${m.senderId === user.uid ? 'bg-indigo-600 text-white rounded-tr-none' : 'bg-gray-100 text-gray-800 rounded-tl-none'}`}>
                  <p className="text-sm">{m.text}</p>
                  <span className={`text-[10px] block mt-1 ${m.senderId === user.uid ? 'text-indigo-200' : 'text-gray-400'}`}>
                    {formatTime(m.timestamp)}
                  </span>
                </div>
              </div>
            ))}
            <div ref={scrollRef} />
          </div>
          <form onSubmit={sendMessage} className="p-4 border-t flex space-x-2">
            <input 
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              className="flex-1 bg-gray-100 rounded-full px-4 py-2 outline-none" 
              placeholder="Type a message..." 
            />
            <button className="bg-indigo-600 text-white p-2 rounded-full"><Send className="w-5 h-5" /></button>
          </form>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <h2 className="text-2xl font-black px-4 mb-4">Messages</h2>
          {chats.length === 0 ? (
            <div className="p-12 text-center text-gray-400">No active conversations. Visit a profile to start chatting!</div>
          ) : (
            chats.map(chat => (
              <div 
                key={chat.id} 
                onClick={() => setSelectedChatId(chat.id)}
                className="flex items-center p-4 bg-white border-b hover:bg-gray-50 cursor-pointer"
              >
                <div className="w-12 h-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 font-bold">
                  C
                </div>
                <div className="ml-4 flex-1">
                  <div className="flex justify-between">
                    <span className="font-bold">Chat Session</span>
                    <span className="text-xs text-gray-400">{formatTime(chat.lastTimestamp)}</span>
                  </div>
                  <p className="text-sm text-gray-500 truncate">{chat.lastMessage}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function SettingsPage({ user, profile, setProfile }) {
  const [editingProfile, setEditingProfile] = useState({ ...profile });
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid);
    await updateDoc(docRef, editingProfile);
    setProfile(editingProfile);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const deleteAccount = async () => {
    const confirmed = window.confirm("Are you sure you want to delete your account? This action is irreversible.");
    if (confirmed) {
      // In a real app, delete Firestore records here. For this demo, just sign out.
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid));
      signOut(auth);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-8">
      <h2 className="text-2xl font-black">Account Settings</h2>
      
      <section className="bg-white p-6 rounded-3xl border shadow-sm space-y-6">
        <h3 className="text-lg font-bold flex items-center space-x-2">
          <User className="w-5 h-5" /> <span>Edit Profile</span>
        </h3>
        <div className="space-y-4">
          <div>
            <label className="text-sm text-gray-500">Username</label>
            <input 
              value={editingProfile.username} 
              onChange={(e) => setEditingProfile({ ...editingProfile, username: e.target.value })}
              className="w-full mt-1 px-4 py-2 bg-gray-50 border rounded-xl" 
            />
          </div>
          <div>
            <label className="text-sm text-gray-500">Bio</label>
            <textarea 
              value={editingProfile.bio} 
              onChange={(e) => setEditingProfile({ ...editingProfile, bio: e.target.value })}
              className="w-full mt-1 px-4 py-2 bg-gray-50 border rounded-xl resize-none h-24" 
            />
          </div>
          <div>
            <label className="text-sm text-gray-500">Avatar URL</label>
            <input 
              value={editingProfile.avatar} 
              onChange={(e) => setEditingProfile({ ...editingProfile, avatar: e.target.value })}
              className="w-full mt-1 px-4 py-2 bg-gray-50 border rounded-xl" 
            />
          </div>
          <button 
            onClick={handleSave}
            className="w-full bg-indigo-600 text-white font-bold py-3 rounded-xl hover:bg-indigo-700 transition-colors"
          >
            {saved ? 'Changes Saved!' : 'Save Profile Changes'}
          </button>
        </div>
      </section>

      <section className="bg-white p-6 rounded-3xl border shadow-sm space-y-6">
        <h3 className="text-lg font-bold flex items-center space-x-2">
          <Lock className="w-5 h-5" /> <span>Privacy</span>
        </h3>
        <div className="flex items-center justify-between">
          <div>
            <p className="font-medium">Private Account</p>
            <p className="text-sm text-gray-500">Only approved followers can see your posts.</p>
          </div>
          <button 
            onClick={() => setEditingProfile({ ...editingProfile, isPrivate: !editingProfile.isPrivate })}
            className={`w-12 h-6 rounded-full p-1 transition-colors ${editingProfile.isPrivate ? 'bg-indigo-600' : 'bg-gray-300'}`}
          >
            <div className={`w-4 h-4 bg-white rounded-full transition-transform ${editingProfile.isPrivate ? 'translate-x-6' : 'translate-x-0'}`} />
          </button>
        </div>
      </section>

      <section className="bg-red-50 p-6 rounded-3xl border border-red-100 space-y-4">
        <h3 className="text-lg font-bold text-red-600 flex items-center space-x-2">
          <Trash2 className="w-5 h-5" /> <span>Danger Zone</span>
        </h3>
        <p className="text-sm text-red-500">Permanently remove your account and all associated content from vynk.</p>
        <button 
          onClick={deleteAccount}
          className="w-full bg-red-600 text-white font-bold py-3 rounded-xl hover:bg-red-700 transition-colors"
        >
          Delete My Account
        </button>
      </section>
    </div>
  );
}