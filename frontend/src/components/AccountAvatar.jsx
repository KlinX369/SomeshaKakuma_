import { useEffect, useRef, useState } from 'react';
import { Camera, LoaderCircle } from 'lucide-react';
import { secureFetch } from '../auth/authApi';
import './AccountAvatar.css';

function getAvatarUrl(user) {
  return String(user?.photoUrl || user?.avatar || '');
}

export default function AccountAvatar({ user, className = '', size = 40, onAvatarUpdated }) {
  const inputRef = useRef(null);
  const sourceAvatarUrl = getAvatarUrl(user);
  const [avatarOverride, setAvatarOverride] = useState(null);
  const avatarUrl = avatarOverride?.sourceUrl === sourceAvatarUrl ? avatarOverride.url : sourceAvatarUrl;
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState({ message: '', isError: false });

  useEffect(() => {
    const syncAvatar = (event) => {
      const nextAvatar = String(event.detail?.photoUrl || event.detail?.avatar || '');
      setAvatarOverride({ sourceUrl: sourceAvatarUrl, url: nextAvatar });
    };
    window.addEventListener('somesha:profile-avatar-updated', syncAvatar);
    return () => window.removeEventListener('somesha:profile-avatar-updated', syncAvatar);
  }, [sourceAvatarUrl]);

  const handleFileChange = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({ message: 'Choose a PNG, JPEG, or WebP image.', isError: true });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ message: 'Profile photos must be 5 MB or smaller.', isError: true });
      return;
    }

    setUploading(true);
    setFeedback({ message: '', isError: false });
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await secureFetch('/api/auth/avatar', { method: 'POST', body: formData });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Profile photo upload failed.');

      const nextAvatar = getAvatarUrl(result.user);
      if (!nextAvatar) throw new Error('The server did not return the saved profile photo.');

      let storedUser = {};
      try {
        storedUser = JSON.parse(localStorage.getItem('user_data') || '{}');
      } catch {
        storedUser = {};
      }
      const updatedUser = { ...storedUser, ...result.user, avatar: nextAvatar, photoUrl: nextAvatar };
      localStorage.setItem('user_data', JSON.stringify(updatedUser));
      setAvatarOverride({ sourceUrl: sourceAvatarUrl, url: nextAvatar });
      setFeedback({ message: 'Profile photo updated.', isError: false });
      window.dispatchEvent(new CustomEvent('somesha:profile-avatar-updated', { detail: updatedUser }));
      onAvatarUpdated?.(updatedUser);
    } catch (error) {
      setFeedback({ message: error.message || 'Profile photo upload failed.', isError: true });
    } finally {
      setUploading(false);
    }
  };

  const fallback = String(user?.name || user?.email || 'U').trim().charAt(0).toUpperCase() || 'U';
  const action = avatarUrl ? 'Change profile photo' : 'Add profile photo';

  return (
    <span className="account-avatar-control">
      <button
        type="button"
        className={`account-avatar-button ${className}`.trim()}
        style={{ '--account-avatar-size': `${size}px` }}
        aria-label={action}
        aria-busy={uploading}
        title={action}
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
      >
        {avatarUrl
          ? <img src={avatarUrl} alt={`${user?.name || 'User'} profile photo`} />
          : <span>{fallback}</span>}
        <span className="account-avatar-edit" aria-hidden="true">
          {uploading ? <LoaderCircle size={12} className="account-avatar-spinner" /> : <Camera size={12} />}
        </span>
      </button>
      <input
        ref={inputRef}
        className="account-avatar-file"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label="Select profile photo"
        onChange={handleFileChange}
      />
      {feedback.message && (
        <span className={`account-avatar-feedback ${feedback.isError ? 'error' : ''}`} role={feedback.isError ? 'alert' : 'status'}>
          {feedback.message}
        </span>
      )}
    </span>
  );
}
