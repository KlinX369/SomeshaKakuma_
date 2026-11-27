import React, { useState, useEffect } from 'react';
import { 
  Users, GraduationCap, Wallet, Megaphone, LayoutDashboard, 
  Search, Bell, Menu, X, Moon, Sun, LogOut, CheckCircle2, 
  Plus, Settings, BookOpen, ShieldCheck, AlertCircle, 
  UserX, UserCheck, Trash2, Zap, Edit, KeyRound, BookMarked,
  Building2, Upload, File, Image as ImageIcon, Send, Pencil, ExternalLink, Calendar,
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, 
  ResponsiveContainer, PieChart, Pie, Cell 
} from 'recharts';
import { secureFetch } from '../../auth/authApi';
import StudentCreateModal from './StudentCreateModal';
import StudentProfile from '../Students/StudentProfile';
import InstructorProfile from './InstructorProfile';
import NotificationBell from '../../components/NotificationBell';
import FinanceTab from './FinanceTab';
import LibraryTab from './LibraryTab';
import AnnouncementsTab from './AnnouncementsTab';

// =========================================================
// SAFE API FETCHERS
// =========================================================
const fetchSchoolStats = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/stats');
    if (!res.ok) return { students: 0, staff: 0, activeStaff: 0, attendance: '0%', revenue: 'KES 0' };
    return await res.json();
  } catch { return { students: 0, staff: 0, activeStaff: 0, attendance: '0%', revenue: 'KES 0' }; }
};

const fetchUsers = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/users');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch { return []; }
};

const fetchSubjects = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/subjects'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

const fetchClasses = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/classes'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

const fetchStreams = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/streams'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

const fetchClusters = async () => {
  try { const res = await secureFetch('/api/sch-admin/academics/clusters'); if (!res.ok) return []; return await res.json(); } catch { return []; }
};

const fetchDepartments = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/academics/departments');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch { return []; }
};

const fetchClassSubjects = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/academics/class-subjects');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch { return []; }
};

// NEW: Announcements fetchers
const fetchOrgAnnouncements = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/announcements/organization');
    if (!res.ok) return { items: [], total: 0 };
    return await res.json();
  } catch { return { items: [], total: 0 }; }
};

const fetchSchoolAnnouncements = async () => {
  try {
    const res = await secureFetch('/api/sch-admin/announcements');
    if (!res.ok) return { items: [], total: 0 };
    return await res.json();
  } catch { return { items: [], total: 0 }; }
};

// =========================================================
// HELPERS
// =========================================================
const USER_CATEGORIES = {
  admin:      ['sch-admin', 'academic', 'finance', 'librarian', 'admin'],
  student:    ['student'],
  instructor: ['instructor', 'tutor'],
};

const categorizeUser = (u) => {
  if (USER_CATEGORIES.admin.includes(u.role)) return 'admin';
  if (USER_CATEGORIES.instructor.includes(u.role)) return 'instructor';
  if (USER_CATEGORIES.student.includes(u.role)) return 'student';
  return 'others';
};

const fmtDate = (v) => (v ? new Date(v).toLocaleString() : '—');
const fmtDateTime = (v) => v ? new Date(v).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const fmtBytes = (b) => {
  if (!b) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
};
const isImage = (m) => typeof m === 'string' && m.startsWith('image/');

// Cluster helpers (unchanged from your file)
const getClustersForClass = (allClusters, classId) => {
  if (!classId) return [];
  return (allClusters || []).filter(c => String(c.classId?._id || c.classId) === String(classId));
};
const clusterSubjectId = (s) => (typeof s === 'object' && s !== null ? String(s._id || '') : String(s));
const clusterSubjectName = (s) => (typeof s === 'object' && s !== null ? (s.name || '') : '');
const getSubjectClusterCount = (cluster, enrolledSubjects) => {
  if (!cluster) return 0;
  const ids = new Set();
  const names = new Set();
  (cluster.subjectIds || []).forEach(s => {
    const id = clusterSubjectId(s);
    if (id) ids.add(id);
    const name = clusterSubjectName(s).toLowerCase();
    if (name) names.add(name);
  });
  return (enrolledSubjects || []).filter(e => {
    const eid = String(e.subjectId || e.classSubjectId || '');
    const ename = (e.name || '').toLowerCase();
    return ids.has(eid) || names.has(ename);
  }).length;
};
const getClusterBadgeClass = (count, min, max) => {
  if (count < min) return 'under';
  if (count >= max) return 'full';
  return 'ok';
};

// =========================================================
// COMPONENTS
// =========================================================
const KPICard = ({ title, value, icon: Icon, note }) => (
  <div className="sa-card kpi-card">
    <div className="kpi-icon"><Icon size={22} /></div>
    <div>
      <p className="kpi-title">{title}</p>
      <h3 className="kpi-value">{value}</h3>
      <p className="kpi-note">{note}</p>
    </div>
  </div>
);

const RowAvatar = ({ user }) => {
  const src = user?.photoUrl || user?.avatar;
  const initial = (user?.name || user?.email || 'U').charAt(0).toUpperCase();
  return (
    <div className="row-avatar">
      {src ? <img src={src} alt="" /> : initial}
    </div>
  );
};

// NEW: announcement card for both sub-tabs
const AnnouncementCard = ({ ann, onOpen }) => {
  const priority = ann.priority || 'normal';
  const images = (ann.attachments || []).filter(a => isImage(a.mimeType));
  const docs = (ann.attachments || []).filter(a => !isImage(a.mimeType));
  return (
    <article className={`sa-ann-card priority-${priority}`} onClick={() => onOpen(ann)}>
      <div className="sa-ann-accent" />
      <div className="sa-ann-body">
        <div className="sa-ann-badges">
          {priority !== 'normal' && (
            <span className={`sa-ann-badge ${priority}`}>{priority.toUpperCase()}</span>
          )}
          {(ann.attachments || []).length > 0 && (
            <span className="sa-ann-badge subtle">
              <PaperclipIcon /> {ann.attachments.length}
            </span>
          )}
        </div>
        <h4 className="sa-ann-title">{ann.title}</h4>
        <p className="sa-ann-snippet">{ann.content.length > 200 ? ann.content.slice(0, 200) + '…' : ann.content}</p>
        {images.length > 0 && (
          <div className="sa-ann-thumbs">
            {images.slice(0, 3).map((img, i) => (
              <div key={i} className="sa-ann-thumb">
                <img src={img.url} alt={img.fileName} loading="lazy"
                  onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              </div>
            ))}
            {images.length > 3 && <div className="sa-ann-thumb-more">+{images.length - 3}</div>}
          </div>
        )}
        <div className="sa-ann-meta-row">
          <span><Calendar size={11} /> {fmtDateTime(ann.createdAt)}</span>
          {ann.createdBy?.name && <span>· {ann.createdBy.name}</span>}
          {docs.length > 0 && <span>· {docs.length} file{docs.length !== 1 ? 's' : ''}</span>}
        </div>
      </div>
    </article>
  );
};

const PaperclipIcon = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
  </svg>
);

// =========================================================
// MAIN COMPONENT
// =========================================================
export default function SchAdminDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  
  // Data State
  const [stats, setStats] = useState({ students: 0, staff: 0, activeStaff: 0, attendance: '0%', revenue: 'KES 0' });
  const [users, setUsers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [classes, setClasses] = useState([]);
  const [streams, setStreams] = useState([]);
  const [clusters, setClusters] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [classSubjects, setClassSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  // NEW: Announcements state
  const [annSubTab, setAnnSubTab] = useState('organization'); // 'organization' | 'school'
  const [orgAnnouncements, setOrgAnnouncements] = useState({ items: [], total: 0 });
  const [schoolAnnouncements, setSchoolAnnouncements] = useState({ items: [], total: 0 });
  const [annLoading, setAnnLoading] = useState(false);
  const [viewingAnn, setViewingAnn] = useState(null);
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState(null);
  const [annForm, setAnnForm] = useState({ title: '', content: '', priority: 'normal', attachments: [] });
  const [annError, setAnnError] = useState('');
  const [annSubmitting, setAnnSubmitting] = useState(false);
  const [uploadingAnnFile, setUploadingAnnFile] = useState(false);

  // UI State
  const [acadSubTab, setAcadSubTab] = useState('subjects');
  const [searchQuery, setSearchQuery] = useState('');
  const [userCategory, setUserCategory] = useState('admin');
  
  // Modal States
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState(''); 
  const [editingId, setEditingId] = useState(null);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  
  // Profile overlays
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [studentProfileId, setStudentProfileId] = useState(null);
  const [instructorProfileId, setInstructorProfileId] = useState(null);
  
  const [editingUser, setEditingUser] = useState(null);
  const [editingStudentProfile, setEditingStudentProfile] = useState(null);
  const [editingInstructorProfile, setEditingInstructorProfile] = useState(null);
  
  // Form States
  const [userForm, setUserForm] = useState({ 
    name: '', email: '', role: 'student', classId: '', streamId: '',
    admissionNumber: '', guardianName: '', guardianPhone: '', guardianEmail: '',
    guardianRelationship: 'Guardian', departmentId: '',
    isClassTeacher: false, classTeacherStreamId: '',
  });
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '' });
  const [classForm, setClassForm] = useState({ name: '' });
  const [streamForm, setStreamForm] = useState({ classId: '', name: '' });
  const [clusterForm, setClusterForm] = useState({ classId: '', name: '', minSelections: 1, maxSelections: 1, subjectIds: [] });
  const [compulsoryForm, setCompulsoryForm] = useState({ subjectIds: [] });
  const [departmentForm, setDepartmentForm] = useState({ name: '', description: '' });
  
  // Teaching assignment
  const [newTeachingStreamId, setNewTeachingStreamId] = useState('');
  const [newTeachingSubjectId, setNewTeachingSubjectId] = useState('');
  const [teachingBusy, setTeachingBusy] = useState(false);
  
  // Student subjects
  const [newStudentSubjectId, setNewStudentSubjectId] = useState('');
  const [subjectBusy, setSubjectBusy] = useState(false);
  
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  })();

  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  const loadData = async () => {
    setLoading(true);
    const [sData, uData, subData, clsData, strData, clusData, deptData, csData] = await Promise.all([
      fetchSchoolStats(), fetchUsers(), fetchSubjects(), fetchClasses(), fetchStreams(), fetchClusters(), fetchDepartments(), fetchClassSubjects()
    ]);
    setStats(sData);
    setUsers(uData);
    setSubjects(subData);
    setClasses(clsData);
    setStreams(strData);
    setClusters(clusData);
    setDepartments(deptData);
    setClassSubjects(csData);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  // NEW: lazy-load announcements when tab opens
  useEffect(() => {
    if (activeTab === 'announcements') {
      setAnnLoading(true);
      Promise.all([fetchOrgAnnouncements(), fetchSchoolAnnouncements()])
        .then(([org, school]) => {
          setOrgAnnouncements(org);
          setSchoolAnnouncements(school);
        })
        .finally(() => setAnnLoading(false));
    }
  }, [activeTab]);

  const handleLogout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    window.location.href = '/login';
  };

  // ===== Announcement handlers =====
  const reloadAnnouncements = async () => {
    setAnnLoading(true);
    try {
      const [org, school] = await Promise.all([fetchOrgAnnouncements(), fetchSchoolAnnouncements()]);
      setOrgAnnouncements(org);
      setSchoolAnnouncements(school);
    } finally { setAnnLoading(false); }
  };

  const openCreateAnnouncement = () => {
    setEditingAnn(null);
    setAnnForm({ title: '', content: '', priority: 'normal', attachments: [] });
    setAnnError('');
    setAnnModalOpen(true);
  };

  const openEditAnnouncement = (ann) => {
    setEditingAnn(ann);
    setAnnForm({
      title: ann.title || '',
      content: ann.content || '',
      priority: ann.priority || 'normal',
      attachments: (ann.attachments || []).map(a => ({ ...a })),
    });
    setAnnError('');
    setAnnModalOpen(true);
  };

  const handleAnnFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAnnFile(true);
    setAnnError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('context', 'OTHER');
      const res = await secureFetch('/api/upload', { method: 'POST', body: fd });
      if (res.status === 404) {
        throw new Error('Upload route returned 404. Test GET /api/upload/ping — if that also 404s, restart the backend (node server.js).');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `Upload failed (${res.status}).`);
      setAnnForm(f => ({
        ...f,
        attachments: [...f.attachments, {
          url: data.file.url,
          fileName: data.file.originalName,
          mimeType: data.file.mimeType,
          size: data.file.size,
        }],
      }));
    } catch (err) {
      setAnnError(err.message);
    } finally {
      setUploadingAnnFile(false);
      e.target.value = '';
    }
  };

  const removeAnnAttachment = (idx) => {
    setAnnForm(f => ({ ...f, attachments: f.attachments.filter((_, i) => i !== idx) }));
  };

  const handleSubmitAnnouncement = async (e) => {
    e.preventDefault();
    setAnnError('');
    if (!annForm.title.trim() || !annForm.content.trim()) {
      return setAnnError('Title and content are required.');
    }
    setAnnSubmitting(true);
    try {
      const isEdit = Boolean(editingAnn);
      const url = isEdit ? `/api/sch-admin/announcements/${editingAnn._id}` : '/api/sch-admin/announcements';
      const method = isEdit ? 'PATCH' : 'POST';
      const res = await secureFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(annForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `Failed to ${isEdit ? 'update' : 'post'}.`);
      setAnnModalOpen(false);
      await reloadAnnouncements();
    } catch (err) {
      setAnnError(err.message);
    } finally { setAnnSubmitting(false); }
  };

  const handleDeleteAnnouncement = async (id) => {
    if (!window.confirm('Delete this announcement?')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/announcements/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json();
        return alert(d.message || 'Delete failed.');
      }
      setViewingAnn(null);
      await reloadAnnouncements();
    } catch { alert('Delete failed.'); }
  };

  // NEW: handle notification click — navigate to announcement if it's an org announcement
  const handleNotificationNavigate = (link, notification) => {
    if (notification?.type === 'org_announcement' && notification?.relatedId) {
      setActiveTab('announcements');
      setAnnSubTab('organization');
      // Try to open detail from the currently loaded list
      const target = (orgAnnouncements.items || []).find(a => String(a._id) === String(notification.relatedId));
      if (target) {
        setViewingAnn(target);
      } else {
        // If not yet loaded, force a reload then open after
        fetchOrgAnnouncements().then((data) => {
          setOrgAnnouncements(data);
          const found = (data.items || []).find(a => String(a._id) === String(notification.relatedId));
          if (found) setViewingAnn(found);
        });
      }
      return;
    }
    if (link) {
      window.location.href = link;
    }
  };

  const openModal = (type, data = null) => {
    setModalType(type);
    setFormError('');
    setEditingId(data ? data._id : null);
    if (type === 'user' && !data) {
      setEditingUser(null);
      setEditingStudentProfile(null);
      setEditingInstructorProfile(null);
      setUserForm({
        name: '', email: '', role: 'student', classId: '', streamId: '',
        admissionNumber: '', guardianName: '', guardianPhone: '', guardianEmail: '',
        guardianRelationship: 'Guardian', departmentId: '',
        isClassTeacher: false, classTeacherStreamId: '',
      });
    }
    if (type === 'subject') setSubjectForm(data ? { name: data.name, code: data.code } : { name: '', code: '' });
    if (type === 'class') setClassForm({ name: '' });
    if (type === 'stream') setStreamForm({ classId: '', name: '' });
    if (type === 'compulsory') {
      const currentCompulsories = subjects.filter(s => s.isCompulsory).map(s => s._id);
      setCompulsoryForm({ subjectIds: currentCompulsories });
    }
    if (type === 'cluster') {
      setClusterForm(data ? {
        classId: data.classId?._id || data.classId,
        name: data.name,
        minSelections: data.minSelections,
        maxSelections: data.maxSelections,
        subjectIds: data.subjectIds?.map(s => s._id || s) || []
      } : { classId: '', name: '', minSelections: 1, maxSelections: 1, subjectIds: [] });
    }
    if (type === 'department') {
      setDepartmentForm(data ? { name: data.name, description: data.description || '' } : { name: '', description: '' });
    }
    setModalOpen(true);
  };

  const openEditUser = async (u) => {
    setFormError('');
    setEditingUser(u);
    setEditingId(u._id);
    setModalType('user');
    setUserForm({
      name: u.name || '',
      email: u.email || '',
      role: u.role || 'student',
      classId: u.classId?._id || u.classId || '',
      streamId: u.streamId?._id || u.streamId || '',
      admissionNumber: u.studentId || '',
      guardianName: u.guardianName || '',
      guardianPhone: u.guardianPhone || '',
      guardianEmail: u.guardianEmail || '',
      guardianRelationship: u.guardianRelationship || 'Guardian',
      departmentId: u.departmentId?._id || u.departmentId || '',
      isClassTeacher: Boolean(u.isClassTeacher),
      classTeacherStreamId: u.classTeacherStreamId?._id || u.classTeacherStreamId || '',
    });
    setEditingStudentProfile(null);
    setEditingInstructorProfile(null);
    setNewTeachingStreamId('');
    setNewTeachingSubjectId('');
    setNewStudentSubjectId('');
    setModalOpen(true);

    if (u.role === 'student') {
      try {
        const res = await secureFetch(`/api/sch-admin/students/${u._id}/profile`);
        if (res.ok) {
          const data = await res.json();
          const p = data.student || {};
          setEditingStudentProfile(p);
          setUserForm((prev) => ({
            ...prev,
            admissionNumber: p.admissionNumber || prev.admissionNumber,
            guardianName: p.guardianName || prev.guardianName,
            guardianPhone: p.guardianPhone || prev.guardianPhone,
            guardianEmail: p.guardianEmail || prev.guardianEmail,
            guardianRelationship: p.guardianRelationship || prev.guardianRelationship,
            classId: p.classId || prev.classId,
            streamId: p.streamId || prev.streamId,
          }));
        }
      } catch (_) { /* silent */ }
    } else if (u.role === 'instructor' || u.role === 'tutor') {
      try {
        const res = await secureFetch(`/api/sch-admin/instructors/${u._id}/profile`);
        if (res.ok) {
          const data = await res.json();
          const p = data.instructor || {};
          setEditingInstructorProfile(p);
          setUserForm((prev) => ({
            ...prev,
            isClassTeacher: Boolean(p.isClassTeacher),
            classTeacherStreamId: p.classTeacher?.streamId || '',
            departmentId: p.departmentId || prev.departmentId,
          }));
        }
      } catch (_) { /* silent */ }
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setIsSubmitting(true);
    try {
      let url = '';
      let method = editingId ? 'PATCH' : 'POST';
      let payload = {};

      if (modalType === 'user') {
        url = editingId ? `/api/sch-admin/users/${editingId}` : '/api/sch-admin/users';
        if (editingId && editingUser?.role === 'student') {
          payload = {
            name: userForm.name,
            email: userForm.email,
            admissionNumber: userForm.admissionNumber,
            classId: userForm.classId || null,
            streamId: userForm.streamId || null,
            guardianName: userForm.guardianName,
            guardianPhone: userForm.guardianPhone,
            guardianEmail: userForm.guardianEmail,
            guardianRelationship: userForm.guardianRelationship,
          };
        } else if (editingId) {
          payload = {
            name: userForm.name,
            email: userForm.email,
            role: userForm.role,
            departmentId: userForm.departmentId || null,
          };
          if (editingUser?.role === 'instructor' || editingUser?.role === 'tutor') {
            payload.isClassTeacher = userForm.isClassTeacher;
            payload.classTeacherStreamId = userForm.isClassTeacher ? (userForm.classTeacherStreamId || null) : null;
          }
        } else {
          payload = {
            name: userForm.name,
            email: userForm.email,
            role: userForm.role,
            classId: userForm.classId,
            streamId: userForm.streamId,
            departmentId: userForm.departmentId || null,
          };
        }
      } else if (modalType === 'subject') {
        url = editingId ? `/api/sch-admin/academics/subjects/${editingId}` : '/api/sch-admin/academics/subjects';
        payload = subjectForm;
      } else if (modalType === 'class') {
        url = '/api/sch-admin/academics/classes';
        payload = classForm;
      } else if (modalType === 'stream') {
        url = '/api/sch-admin/academics/streams';
        payload = streamForm;
      } else if (modalType === 'compulsory') {
        url = '/api/sch-admin/academics/compulsories';
        payload = compulsoryForm;
      } else if (modalType === 'cluster') {
        url = editingId ? `/api/sch-admin/academics/clusters/${editingId}` : '/api/sch-admin/academics/clusters';
        payload = clusterForm;
      } else if (modalType === 'department') {
        url = editingId ? `/api/sch-admin/academics/departments/${editingId}` : '/api/sch-admin/academics/departments';
        payload = departmentForm;
      }

      const res = await secureFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save.');
      setModalOpen(false);
      setEditingUser(null);
      setEditingStudentProfile(null);
      setEditingInstructorProfile(null);
      loadData();
      alert('Saved successfully!');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddTeaching = async () => {
    if (!newTeachingStreamId || !newTeachingSubjectId) {
      return alert('Select both a stream and a subject.');
    }
    setTeachingBusy(true);
    try {
      const res = await secureFetch(`/api/sch-admin/instructors/${editingId}/teachings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ streamId: newTeachingStreamId, subjectId: newTeachingSubjectId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to assign.');
      const pRes = await secureFetch(`/api/sch-admin/instructors/${editingId}/profile`);
      if (pRes.ok) {
        const pd = await pRes.json();
        setEditingInstructorProfile(pd.instructor || null);
      }
      setNewTeachingStreamId('');
      setNewTeachingSubjectId('');
    } catch (err) {
      alert(err.message || 'Failed to assign.');
    } finally {
      setTeachingBusy(false);
    }
  };

  const handleRemoveTeaching = async (classSubjectId) => {
    if (!window.confirm('Remove this teaching assignment?')) return;
    setTeachingBusy(true);
    try {
      const res = await secureFetch(`/api/sch-admin/instructors/${editingId}/teachings/${classSubjectId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to unassign.');
      const pRes = await secureFetch(`/api/sch-admin/instructors/${editingId}/profile`);
      if (pRes.ok) {
        const pd = await pRes.json();
        setEditingInstructorProfile(pd.instructor || null);
      }
    } catch (err) {
      alert(err.message || 'Failed to unassign.');
    } finally {
      setTeachingBusy(false);
    }
  };

  const handleAddStudentSubject = async () => {
    if (!newStudentSubjectId) return alert('Select a subject.');
    const studentClassId =
      userForm.classId ||
      editingStudentProfile?.classId?._id ||
      editingStudentProfile?.classId ||
      '';
    const classClusters = getClustersForClass(clusters, studentClassId);
    const cluster = classClusters.find(c =>
      (c.subjectIds || []).some(s => clusterSubjectId(s) === String(newStudentSubjectId))
    );
    if (cluster) {
      const enrolled = editingStudentProfile?.subjects || [];
      const count = getSubjectClusterCount(cluster, enrolled);
      const max = Number(cluster.maxSelections) || 1;
      if (count >= max) {
        return alert(`Cannot add more subjects from "${cluster.name}" — maximum ${max} allowed.`);
      }
    }
    setSubjectBusy(true);
    try {
      const res = await secureFetch(`/api/sch-admin/students/${editingId}/subjects`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addSubjectId: newStudentSubjectId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to add.');
      const pRes = await secureFetch(`/api/sch-admin/students/${editingId}/profile`);
      if (pRes.ok) {
        const pd = await pRes.json();
        setEditingStudentProfile(pd.student || null);
      }
      setNewStudentSubjectId('');
    } catch (err) {
      alert(err.message || 'Failed to add subject.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleRemoveStudentSubject = async (subjectId) => {
    if (!window.confirm('Remove this subject from the student?')) return;
    const studentClassId =
      userForm.classId ||
      editingStudentProfile?.classId?._id ||
      editingStudentProfile?.classId ||
      '';
    const classClusters = getClustersForClass(clusters, studentClassId);
    const cluster = classClusters.find(c =>
      (c.subjectIds || []).some(s => clusterSubjectId(s) === String(subjectId))
    );
    if (cluster) {
      const enrolled = editingStudentProfile?.subjects || [];
      const count = getSubjectClusterCount(cluster, enrolled);
      const min = Number(cluster.minSelections) || 1;
      if (count - 1 < min) {
        return alert(`Cannot remove — "${cluster.name}" requires a minimum of ${min} subject${min > 1 ? 's' : ''}.`);
      }
    }
    setSubjectBusy(true);
    try {
      const res = await secureFetch(`/api/sch-admin/students/${editingId}/subjects`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ removeSubjectId: subjectId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to remove.');
      const pRes = await secureFetch(`/api/sch-admin/students/${editingId}/profile`);
      if (pRes.ok) {
        const pd = await pRes.json();
        setEditingStudentProfile(pd.student || null);
      }
    } catch (err) {
      alert(err.message || 'Failed to remove subject.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      const res = await secureFetch(`/api/sch-admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole })
      });
      if (res.ok) loadData();
    } catch (err) { console.error(err); }
  };

  const handleToggleStatus = async (userId) => {
    try {
      const res = await secureFetch(`/api/sch-admin/users/${userId}/status`, { method: 'PATCH' });
      if (res.ok) loadData();
    } catch (err) { console.error(err); }
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Permanently delete this user?')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/users/${userId}`, { method: 'DELETE' });
      if (res.ok) loadData();
      else alert((await res.json()).message);
    } catch { alert('Error deleting user.'); }
  };

  const handleResetPassword = async (studentId, studentName) => {
    if (!window.confirm(`Re-issue credentials for ${studentName || 'this student'}?`)) return;
    try {
      const res = await secureFetch(`/api/sch-admin/students/${studentId}/reset-password`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to reset password.');
      const d = data.dispatch || [];
      const sent = d.filter((x) => x.ok && !x.mocked).length;
      const mocked = d.filter((x) => x.mocked).length;
      const failed = d.filter((x) => !x.ok).length;
      const summary = [sent ? `${sent} sent` : null, mocked ? `${mocked} mocked (dev)` : null, failed ? `${failed} failed` : null].filter(Boolean).join(', ') || 'no channels available';
      alert(`Credentials re-issued.\n\nUsername: ${data.credentials.loginEmail}\nPassword: ${data.credentials.password}\n\nDelivery: ${summary}`);
      loadData();
    } catch (err) { alert(err.message || 'Failed to reset password.'); }
  };

  const openUserProfile = async (u) => {
    if (u.role === 'student') { setStudentProfileId(u._id); return; }
    if (u.role === 'instructor' || u.role === 'tutor') { setInstructorProfileId(u._id); return; }
    setProfileData(u);
    setProfileOpen(true);
    setProfileLoading(true);
    try {
      const res = await secureFetch(`/api/sch-admin/users/${u._id}`);
      if (res.ok) {
        const data = await res.json();
        if (data.user) setProfileData(data.user);
      }
    } catch (err) { console.warn('Profile enrichment failed:', err); }
    finally { setProfileLoading(false); }
  };

  const closeUserProfile = () => {
    setProfileOpen(false);
    setProfileData(null);
    setProfileLoading(false);
  };

  const handleDeleteClass = async (classId) => {
    if (!window.confirm('Delete this class? All streams inside it must be deleted first.')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/academics/classes/${classId}`, { method: 'DELETE' });
      if (res.ok) loadData();
      else alert((await res.json()).message);
    } catch { alert('Error deleting class.'); }
  };

  const handleDeleteStream = async (streamId) => {
    if (!window.confirm('Delete this stream?')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/academics/streams/${streamId}`, { method: 'DELETE' });
      if (res.ok) loadData();
      else alert((await res.json()).message);
    } catch { alert('Error deleting stream.'); }
  };

  const handleDeleteDepartment = async (deptId) => {
    if (!window.confirm('Delete this department?')) return;
    try {
      const res = await secureFetch(`/api/sch-admin/academics/departments/${deptId}`, { method: 'DELETE' });
      if (res.ok) loadData();
      else alert((await res.json()).message);
    } catch { alert('Error deleting department.'); }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'academics', label: 'Academics', icon: GraduationCap },
    { id: 'finance', label: 'Finance & Fees', icon: Wallet },
    { id: 'library', label: 'Library', icon: BookOpen },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'settings', label: 'School Settings', icon: Settings },
  ];

  const filteredUsers = users.filter(u => {
    const cat = categorizeUser(u);
    if (cat !== userCategory) return false;
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q
      || (u.name || '').toLowerCase().includes(q)
      || (u.email || '').toLowerCase().includes(q);
    return matchesSearch;
  });

  const categoryCounts = users.reduce((acc, u) => {
    const cat = categorizeUser(u);
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, { admin: 0, student: 0, instructor: 0, others: 0 });

  const userCategoryTabs = [
    { id: 'admin',      label: 'Admin',       icon: ShieldCheck,    count: categoryCounts.admin },
    { id: 'student',    label: 'Students',    icon: GraduationCap,  count: categoryCounts.student },
    { id: 'instructor', label: 'Instructors', icon: Users,          count: categoryCounts.instructor },
    { id: 'others',     label: 'Others',      icon: UserCheck,      count: categoryCounts.others },
  ];

  const modalStreams = streams.filter(s => s.classId?._id === userForm.classId);

  const getDepartmentName = (u) => {
    if (u.departmentId) {
      const d = departments.find(dep => String(dep._id) === String(u.departmentId?._id || u.departmentId));
      if (d) return d.name;
    }
    return u.department || '—';
  };

  return (
    <div className="sa-wrapper">
      <style>{css}</style>

      {isSidebarOpen && <div className="sa-overlay" onClick={() => setIsSidebarOpen(false)} />}

      <aside className={`sa-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="sa-brand">
          <div className="sa-logo">S</div>
          <div><h1>SomeshaKakuma</h1><p>School Admin</p></div>
          <button className="sa-close-btn" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <nav className="sa-nav">
          <p className="sa-nav-label">Main Menu</p>
          {navItems.map(item => (
            <button key={item.id} className={`sa-nav-item ${activeTab === item.id ? 'active' : ''}`} onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); }}>
              <item.icon size={18} />{item.label}
            </button>
          ))}
        </nav>

        <div className="sa-sidebar-bottom">
          <div className="sa-user-mini">
            <div className="sa-avatar">{user.name?.charAt(0) || 'A'}</div>
            <div><p>{user.name || 'School Admin'}</p><span>{user.email}</span></div>
          </div>
          <button className="sa-logout" onClick={handleLogout}><LogOut size={16} /> Sign Out</button>
        </div>
      </aside>

      <main className="sa-main">
        <header className="sa-topbar">
          <div className="sa-topbar-left">
            <button className="sa-menu-btn" onClick={() => setIsSidebarOpen(true)}><Menu size={24} /></button>
            <h2 className="sa-page-title">{navItems.find(n => n.id === activeTab)?.label}</h2>
          </div>
          <div className="sa-topbar-right">
            <button className="sa-icon-btn" onClick={() => setIsDark(!isDark)}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <NotificationBell onNavigate={handleNotificationNavigate} />
            <div className="sa-profile-pic">{user.name?.charAt(0) || 'A'}</div>
          </div>
        </header>

        <div className="sa-content">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="sa-tab-content">
              <div className="sa-grid-kpi">
                <KPICard title="Total Students" value={stats.students} icon={GraduationCap} note="Enrolled this term" />
                <KPICard title="Total Staff" value={stats.staff} icon={Users} note={`${stats.activeStaff} active`} />
                <KPICard title="Attendance Rate" value={stats.attendance} icon={CheckCircle2} note="Today's average" />
                <KPICard title="Fees Collected" value={stats.revenue} icon={Wallet} note="Term to date" />
              </div>
              <div className="sa-grid-charts">
                <div className="sa-card">
                  <h3 className="sa-card-title">Enrollment Trend</h3>
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={[{ name: 'Term 1', students: 0 }, { name: 'Term 2', students: 0 }]}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--sa-border)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} />
                      <YAxis axisLine={false} tickLine={false} />
                      <RechartsTooltip cursor={{ fill: 'transparent' }} />
                      <Bar dataKey="students" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="sa-card">
                  <h3 className="sa-card-title">Role Distribution</h3>
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie data={[
                        { name: 'Students', value: users.filter(u => u.role === 'student').length || 1 },
                        { name: 'Staff', value: users.filter(u => u.role !== 'student').length || 1 }
                      ]} innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                        <Cell fill="#4f46e5" /><Cell fill="#10b981" />
                      </Pie>
                      <RechartsTooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* USER MANAGEMENT */}
          {activeTab === 'users' && (
            <div className="sa-card">
              <div className="sa-table-header">
                <div>
                  <h3 className="sa-card-title">User Management</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--sa-muted)' }}>Click a row to view profile · use the pencil to edit · browse by category below</p>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button className="sa-btn secondary" onClick={() => setStudentModalOpen(true)}>
                    <Plus size={16} /> Enroll Student
                  </button>
                  <button className="sa-btn primary" onClick={() => openModal('user')}><Plus size={16} /> Create User</button>
                </div>
              </div>
              <div className="user-cat-tabs">
                {userCategoryTabs.map(tab => {
                  const Icon = tab.icon;
                  return (
                    <button key={tab.id} className={`user-cat-tab ${userCategory === tab.id ? 'active' : ''}`} onClick={() => setUserCategory(tab.id)}>
                      <Icon size={16} />
                      {tab.label}
                      <span className="user-cat-count">{tab.count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="sa-filters">
                <div className="sa-search-box">
                  <Search size={16} />
                  <input type="text" placeholder={`Search ${userCategoryTabs.find(t => t.id === userCategory)?.label.toLowerCase() || 'users'}...`} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
                </div>
              </div>
              <div className="sa-table-wrapper">
                <table className="sa-table">
                  <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {filteredUsers.map(u => (
                      <tr key={u._id} className="sa-row-clickable" onClick={() => openUserProfile(u)}>
                        <td><div className="user-cell-with-avatar"><RowAvatar user={u} /><b>{u.name}</b></div></td>
                        <td>{u.email}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <select className="sa-role-select" value={u.role} onChange={(e) => handleRoleChange(u._id, e.target.value)} disabled={u.email === user.email}>
                            <option value="student">Student</option><option value="instructor">Instructor</option>
                            <option value="finance">Finance</option><option value="librarian">Librarian</option><option value="academic">Academic</option>
                          </select>
                        </td>
                        <td><span className={`sa-badge ${u.isActive ? 'success' : 'danger'}`}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="sa-actions">
                            <button className="sa-icon-btn" onClick={() => openEditUser(u)} title="Edit"><Edit size={16} color="#4f46e5" /></button>
                            {u.role === 'student' && (
                              <button className="sa-icon-btn" onClick={() => handleResetPassword(u._id, u.name)} title="Re-issue Credentials"><KeyRound size={16} color="#2563eb" /></button>
                            )}
                            <button className="sa-icon-btn" onClick={() => handleToggleStatus(u._id)} disabled={u.email === user.email}>
                              {u.isActive ? <UserX size={16} color="#ef4444" /> : <UserCheck size={16} color="#10b981" />}
                            </button>
                            <button className="sa-icon-btn" onClick={() => handleDeleteUser(u._id)} disabled={u.email === user.email}>
                              <Trash2 size={16} color="#ef4444" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && <tr><td colSpan="5" className="sa-empty">No {userCategory === 'student' ? 'students' : userCategory === 'instructor' ? 'instructors' : userCategory === 'admin' ? 'admins' : 'users'} found{searchQuery ? ' matching your search' : ''}.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ACADEMICS */}
          {activeTab === 'academics' && (
            <div className="sa-card">
              <div className="acad-sub-tabs">
                {['subjects', 'classes', 'streams', 'departments', 'compulsories', 'clusters'].map(t => (
                  <button key={t} className={`acad-sub-tab ${acadSubTab === t ? 'active' : ''}`} onClick={() => setAcadSubTab(t)}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>

              {acadSubTab === 'subjects' && (
                <div>
                  <div className="sa-table-header">
                    <h3 className="sa-card-title">Subjects</h3>
                    <button className="sa-btn primary" onClick={() => openModal('subject')}><Plus size={16} /> Add Subject</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Subject Name</th><th>Code</th><th>Actions</th></tr></thead>
                    <tbody>
                      {subjects.map(s => (
                        <tr key={s._id}><td>{s.name}</td><td>{s.code}</td><td>
                          <button className="sa-icon-btn" onClick={() => openModal('subject', s)}><Edit size={16} color="#4f46e5" /></button>
                        </td></tr>
                      ))}
                      {subjects.length === 0 && <tr><td colSpan="3" className="sa-empty">No subjects.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {acadSubTab === 'classes' && (
                <div>
                  <div className="sa-table-header">
                    <h3 className="sa-card-title">Classes</h3>
                    <button className="sa-btn primary" onClick={() => openModal('class')}><Plus size={16} /> Add Class</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Class Name</th><th>Total Streams</th><th>Actions</th></tr></thead>
                    <tbody>
                      {classes.map(c => (
                        <tr key={c._id}>
                          <td>{c.name}</td>
                          <td>{streams.filter(s => s.classId?._id === c._id).length} streams</td>
                          <td><button className="sa-icon-btn" onClick={() => handleDeleteClass(c._id)}><Trash2 size={16} color="#ef4444" /></button></td>
                        </tr>
                      ))}
                      {classes.length === 0 && <tr><td colSpan="3" className="sa-empty">No classes.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {acadSubTab === 'streams' && (
                <div>
                  <div className="sa-table-header">
                    <h3 className="sa-card-title">Class Streams</h3>
                    <button className="sa-btn primary" onClick={() => openModal('stream')}><Plus size={16} /> Add Stream</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Class</th><th>Stream Name</th><th>Actions</th></tr></thead>
                    <tbody>
                      {streams.map(s => (
                        <tr key={s._id}><td>{s.classId?.name}</td><td>{s.name}</td><td>
                          <button className="sa-icon-btn" onClick={() => handleDeleteStream(s._id)}><Trash2 size={16} color="#ef4444" /></button>
                        </td></tr>
                      ))}
                      {streams.length === 0 && <tr><td colSpan="3" className="sa-empty">No streams.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {acadSubTab === 'departments' && (
                <div>
                  <div className="sa-table-header">
                    <div>
                      <h3 className="sa-card-title">Departments</h3>
                      <p style={{ fontSize: '13px', color: 'var(--sa-muted)', marginTop: '4px' }}>Categories for staff (e.g. Humanities, Sciences).</p>
                    </div>
                    <button className="sa-btn primary" onClick={() => openModal('department')}><Plus size={16} /> Add Department</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Name</th><th>Description</th><th>Staff</th><th>Actions</th></tr></thead>
                    <tbody>
                      {departments.map(d => {
                        const staffCount = users.filter(u => String(u.departmentId?._id || u.departmentId) === String(d._id)).length;
                        return (
                          <tr key={d._id}>
                            <td><b>{d.name}</b></td>
                            <td>{d.description || '—'}</td>
                            <td>{staffCount}</td>
                            <td>
                              <div className="sa-actions">
                                <button className="sa-icon-btn" onClick={() => openModal('department', d)} title="Edit"><Edit size={16} color="#4f46e5" /></button>
                                <button className="sa-icon-btn" onClick={() => handleDeleteDepartment(d._id)} title="Delete"><Trash2 size={16} color="#ef4444" /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {departments.length === 0 && <tr><td colSpan="4" className="sa-empty">No departments created yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {acadSubTab === 'compulsories' && (
                <div>
                  <div className="sa-table-header">
                    <div>
                      <h3 className="sa-card-title">Compulsory Subjects</h3>
                      <p style={{ fontSize: '13px', color: 'var(--sa-muted)', marginTop: '4px' }}>Mandatory for the entire school.</p>
                    </div>
                    <button className="sa-btn primary" onClick={() => openModal('compulsory')}><Zap size={16} /> Manage Compulsories</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Subject Name</th><th>Code</th></tr></thead>
                    <tbody>
                      {subjects.filter(s => s.isCompulsory).map(s => <tr key={s._id}><td>{s.name}</td><td>{s.code}</td></tr>)}
                      {subjects.filter(s => s.isCompulsory).length === 0 && <tr><td colSpan="2" className="sa-empty">No compulsory subjects set yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {acadSubTab === 'clusters' && (
                <div>
                  <div className="sa-table-header">
                    <div>
                      <h3 className="sa-card-title">Optional Clusters</h3>
                      <p style={{ fontSize: '13px', color: 'var(--sa-muted)', marginTop: '4px' }}>Groups of optional subjects per class.</p>
                    </div>
                    <button className="sa-btn primary" onClick={() => openModal('cluster')}><Plus size={16} /> Create Cluster</button>
                  </div>
                  <table className="sa-table">
                    <thead><tr><th>Class</th><th>Cluster Name</th><th>Subjects</th><th>Pick</th><th>Actions</th></tr></thead>
                    <tbody>
                      {clusters.map(c => (
                        <tr key={c._id}>
                          <td>{c.classId?.name}</td>
                          <td>{c.name}</td>
                          <td>{c.subjectIds?.map(s => s.name).join(', ')}</td>
                          <td>{c.minSelections}–{c.maxSelections}</td>
                          <td><button className="sa-icon-btn" onClick={() => openModal('cluster', c)}><Edit size={16} color="#4f46e5" /></button></td>
                        </tr>
                      ))}
                      {clusters.length === 0 && <tr><td colSpan="5" className="sa-empty">No clusters.</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* NEW: ANNOUNCEMENTS TAB (two sub-tabs) */}
          {activeTab === 'announcements' && (
            <div className="sa-card">
              <div className="sa-ann-header">
                <div>
                  <h3 className="sa-card-title" style={{ marginBottom: 4 }}>Announcements</h3>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--sa-muted)' }}>
                    Read announcements from your organization and post announcements to your school.
                  </p>
                </div>
                {annSubTab === 'school' && (
                  <button className="sa-btn primary" onClick={openCreateAnnouncement}>
                    <Plus size={16} /> New School Announcement
                  </button>
                )}
              </div>

              <div className="sa-ann-tabs">
                <button
                  className={`sa-ann-tab ${annSubTab === 'organization' ? 'active' : ''}`}
                  onClick={() => setAnnSubTab('organization')}
                >
                  <Building2 size={15} />
                  Organizational
                  <span className="sa-ann-count">{orgAnnouncements.total || 0}</span>
                </button>
                <button
                  className={`sa-ann-tab ${annSubTab === 'school' ? 'active' : ''}`}
                  onClick={() => setAnnSubTab('school')}
                >
                  <Megaphone size={15} />
                  School's Personal
                  <span className="sa-ann-count">{schoolAnnouncements.total || 0}</span>
                </button>
              </div>

              {annLoading ? (
                <div className="sa-ann-empty">
                  <div className="sa-ann-spinner" />
                  Loading announcements…
                </div>
              ) : (
                <>
                  {annSubTab === 'organization' && (
                    (orgAnnouncements.items || []).length === 0 ? (
                      <div className="sa-ann-empty">
                        <Building2 size={32} />
                        <b>No announcements from your organization yet.</b>
                        <p>You'll be notified when your organization posts a new announcement.</p>
                      </div>
                    ) : (
                      <div className="sa-ann-grid">
                        {orgAnnouncements.items.map(a => (
                          <AnnouncementCard key={a._id} ann={a} onOpen={setViewingAnn} />
                        ))}
                      </div>
                    )
                  )}
                  {annSubTab === 'school' && (
                    (schoolAnnouncements.items || []).length === 0 ? (
                      <div className="sa-ann-empty">
                        <Megaphone size={32} />
                        <b>No school announcements yet.</b>
                        <p>Click "New School Announcement" above to post your first one.</p>
                      </div>
                    ) : (
                      <div className="sa-ann-grid">
                        {schoolAnnouncements.items.map(a => (
                          <div key={a._id} className="sa-ann-wrap">
                            <AnnouncementCard ann={a} onOpen={setViewingAnn} />
                            <div className="sa-ann-actions">
                              <button className="sa-ann-action" onClick={() => openEditAnnouncement(a)} title="Edit">
                                <Pencil size={14} />
                              </button>
                              <button className="sa-ann-action danger" onClick={() => handleDeleteAnnouncement(a._id)} title="Delete">
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'finance' && <FinanceTab />}
{activeTab === 'library' && <LibraryTab />}
{activeTab === 'announcements' && <AnnouncementsTab />}

{activeTab === 'settings' && (
  <div className="sa-card"><div className="sa-empty" style={{ minHeight: '300px' }}>
    <ShieldCheck size={48} style={{ color: 'var(--sa-primary)' }} />
    <h4 style={{ fontSize: '18px', fontWeight: 'bold' }}>Module Pending</h4>
  </div></div>
)}

          
        </div>
      </main>

      {/* CREATE / EDIT MODALS */}
      {modalOpen && (
        <div className="sa-modal-backdrop">
          <form className="sa-modal sa-modal-tall" onSubmit={handleSave}>
            <div className="sa-modal-header">
              <h2>{editingId ? 'Edit' : 'Create'} {modalType === 'compulsory' ? 'Compulsories' : modalType === 'department' ? 'Department' : modalType}</h2>
              <button type="button" onClick={() => { setModalOpen(false); setEditingUser(null); setEditingStudentProfile(null); setEditingInstructorProfile(null); }} className="sa-icon-btn"><X size={20} /></button>
            </div>
            {formError && <div className="sa-alert">{formError}</div>}
            {modalType === 'user' && (
              <>
                <div className="sa-form-group"><label>Full Name</label><input type="text" required value={userForm.name} onChange={e => setUserForm({ ...userForm, name: e.target.value })} /></div>
                <div className="sa-form-group"><label>Email</label><input type="email" required value={userForm.email} onChange={e => setUserForm({ ...userForm, email: e.target.value })} /></div>
                {!editingId && (
                  <div className="sa-form-group">
                    <label>Role</label>
                    <select value={userForm.role} onChange={e => setUserForm({ ...userForm, role: e.target.value, classId: '', streamId: '', departmentId: '' })}>
                      <option value="student">Student</option><option value="instructor">Instructor</option>
                      <option value="finance">Finance</option><option value="librarian">Librarian</option><option value="academic">Academic</option>
                    </select>
                  </div>
                )}
                {(userForm.role === 'student' || editingUser?.role === 'student') && (
                  <>
                    {!editingId && (
                      <>
                        <div className="sa-form-group">
                          <label>Class</label>
                          <select required value={userForm.classId} onChange={e => setUserForm({ ...userForm, classId: e.target.value, streamId: '' })}>
                            <option value="">-- Select --</option>
                            {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                          </select>
                        </div>
                        <div className="sa-form-group">
                          <label>Stream</label>
                          <select required value={userForm.streamId} onChange={e => setUserForm({ ...userForm, streamId: e.target.value })} disabled={!userForm.classId}>
                            <option value="">-- Select --</option>
                            {modalStreams.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                          </select>
                        </div>
                      </>
                    )}
                    {editingId && (
                      <>
                        <div className="sa-form-group"><label>Admission Number</label><input type="text" value={userForm.admissionNumber} onChange={e => setUserForm({ ...userForm, admissionNumber: e.target.value })} /></div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                          <div className="sa-form-group">
                            <label>Class</label>
                            <select value={userForm.classId} onChange={e => setUserForm({ ...userForm, classId: e.target.value, streamId: '' })}>
                              <option value="">-- Select --</option>
                              {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                            </select>
                          </div>
                          <div className="sa-form-group">
                            <label>Stream</label>
                            <select value={userForm.streamId} onChange={e => setUserForm({ ...userForm, streamId: e.target.value })} disabled={!userForm.classId}>
                              <option value="">-- Select --</option>
                              {modalStreams.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                            </select>
                          </div>
                        </div>
                        <div className="sa-form-group"><label>Guardian Name</label><input type="text" value={userForm.guardianName} onChange={e => setUserForm({ ...userForm, guardianName: e.target.value })} /></div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                          <div className="sa-form-group"><label>Guardian Phone</label><input type="tel" value={userForm.guardianPhone} onChange={e => setUserForm({ ...userForm, guardianPhone: e.target.value })} /></div>
                          <div className="sa-form-group"><label>Relationship</label><input type="text" value={userForm.guardianRelationship} onChange={e => setUserForm({ ...userForm, guardianRelationship: e.target.value })} /></div>
                        </div>
                        <div className="sa-form-group"><label>Guardian Email</label><input type="email" value={userForm.guardianEmail} onChange={e => setUserForm({ ...userForm, guardianEmail: e.target.value })} /></div>
                      </>
                    )}
                    {editingId && editingStudentProfile && (() => {
                      const studentClassId = userForm.classId || editingStudentProfile?.classId?._id || editingStudentProfile?.classId || '';
                      const classClusters = getClustersForClass(clusters, studentClassId);
                      const enrolled = editingStudentProfile.subjects || [];
                      const compulsoryMaster = (subjects || []).filter(s => s.isCompulsory);
                      const compulsoryNames = new Set(compulsoryMaster.map(s => (s.name || '').toLowerCase()));
                      const enrolledByCluster = new Map();
                      const unclusteredEnrolled = [];
                      enrolled.forEach((sub) => {
                        const subId = String(sub.subjectId || sub.classSubjectId || '');
                        const subName = (sub.name || '').toLowerCase();
                        if (compulsoryNames.has(subName)) return;
                        const matchedCluster = classClusters.find(c => (c.subjectIds || []).some(s => clusterSubjectId(s) === subId || clusterSubjectName(s).toLowerCase() === subName));
                        if (matchedCluster) {
                          const key = String(matchedCluster._id);
                          if (!enrolledByCluster.has(key)) enrolledByCluster.set(key, []);
                          enrolledByCluster.get(key).push(sub);
                        } else {
                          unclusteredEnrolled.push(sub);
                        }
                      });
                      return (
                        <div className="sa-section-box">
                          <div className="sa-section-title"><BookMarked size={14} /> Enrolled Subjects</div>
                          <div className="sa-subject-list">
                            {compulsoryMaster.length > 0 && (
                              <div className="sa-cluster-group">
                                <div className="sa-cluster-header"><span>Compulsory (all students)</span></div>
                                {compulsoryMaster.map(s => (
                                  <div className="sa-subject-row" key={`comp-${s._id}`}>
                                    <div className="sa-subject-info">
                                      <b>{s.name}</b>
                                      {s.code && <span className="sa-subject-code">{s.code}</span>}
                                      <span className="sa-subject-badge mandatory">Mandatory</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                            {classClusters.map(cluster => {
                              const cEnrolled = enrolledByCluster.get(String(cluster._id)) || [];
                              const count = cEnrolled.length;
                              const min = Number(cluster.minSelections) || 1;
                              const max = Number(cluster.maxSelections) || 1;
                              const canRemove = count > min;
                              return (
                                <div className="sa-cluster-group" key={`cluster-${cluster._id}`}>
                                  <div className="sa-cluster-header">
                                    <span>{cluster.name}</span>
                                    <span className={`sa-cluster-count ${getClusterBadgeClass(count, min, max)}`}>{count}/{max} (min {min})</span>
                                  </div>
                                  {cEnrolled.length === 0 ? (
                                    <p className="sa-subject-empty">No subjects chosen from this cluster yet.</p>
                                  ) : (
                                    cEnrolled.map((sub, idx) => {
                                      const subId = sub.subjectId || sub.classSubjectId;
                                      return (
                                        <div className="sa-subject-row" key={`cl-${cluster._id}-${idx}`}>
                                          <div className="sa-subject-info">
                                            <b>{sub.name}</b>
                                            {sub.code && <span className="sa-subject-code">{sub.code}</span>}
                                            <span className="sa-subject-badge optional">{cluster.name}</span>
                                          </div>
                                          {canRemove && subId && (
                                            <button type="button" className="sa-subject-remove" onClick={() => handleRemoveStudentSubject(subId)} disabled={subjectBusy}>
                                              <X size={14} />
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              );
                            })}
                            {unclusteredEnrolled.length > 0 && (
                              <div className="sa-cluster-group">
                                <div className="sa-cluster-header"><span>Other Subjects</span></div>
                                {unclusteredEnrolled.map((sub, idx) => {
                                  const subId = sub.subjectId || sub.classSubjectId;
                                  return (
                                    <div className="sa-subject-row" key={`other-${idx}`}>
                                      <div className="sa-subject-info">
                                        <b>{sub.name}</b>
                                        {sub.code && <span className="sa-subject-code">{sub.code}</span>}
                                        <span className="sa-subject-badge optional">Optional</span>
                                      </div>
                                      {subId && (
                                        <button type="button" className="sa-subject-remove" onClick={() => handleRemoveStudentSubject(subId)} disabled={subjectBusy}>
                                          <X size={14} />
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            {compulsoryMaster.length === 0 && classClusters.every(c => (enrolledByCluster.get(String(c._id)) || []).length === 0) && unclusteredEnrolled.length === 0 && (
                              <p className="sa-subject-empty">No subjects enrolled yet.</p>
                            )}
                          </div>
                          <div className="sa-subject-add">
                            <label>Add a subject</label>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                              <select value={newStudentSubjectId} onChange={(e) => setNewStudentSubjectId(e.target.value)} style={{ flex: 1 }}>
                                <option value="">— Select subject —</option>
                                {classClusters.map(cluster => {
                                  const cEnrolled = enrolledByCluster.get(String(cluster._id)) || [];
                                  const count = cEnrolled.length;
                                  const max = Number(cluster.maxSelections) || 1;
                                  if (count >= max) return null;
                                  const available = (cluster.subjectIds || []).filter(s => {
                                    const sid = clusterSubjectId(s);
                                    const name = clusterSubjectName(s).toLowerCase();
                                    if (compulsoryNames.has(name)) return false;
                                    return !enrolled.some(e => String(e.subjectId || e.classSubjectId || '') === sid || (e.name || '').toLowerCase() === name);
                                  });
                                  if (available.length === 0) return null;
                                  return (
                                    <optgroup key={`og-${cluster._id}`} label={`${cluster.name} (${count}/${max} chosen)`}>
                                      {available.map(s => {
                                        const sid = clusterSubjectId(s);
                                        const nm = clusterSubjectName(s);
                                        return <option key={sid || nm} value={sid}>{nm}</option>;
                                      })}
                                    </optgroup>
                                  );
                                })}
                                {(() => {
                                  const clusterSubjectIdsSet = new Set();
                                  classClusters.forEach(c => (c.subjectIds || []).forEach(s => { const id = clusterSubjectId(s); if (id) clusterSubjectIdsSet.add(id); }));
                                  const available = (subjects || []).filter(s => {
                                    if (s.isCompulsory) return false;
                                    if (clusterSubjectIdsSet.has(String(s._id))) return false;
                                    return !enrolled.some(e => String(e.subjectId || e.classSubjectId || '') === String(s._id) || (e.name || '').toLowerCase() === (s.name || '').toLowerCase());
                                  });
                                  if (available.length === 0) return null;
                                  return (
                                    <optgroup label="Other Subjects">
                                      {available.map(s => <option key={s._id} value={s._id}>{s.name}{s.code ? ` — ${s.code}` : ''}</option>)}
                                    </optgroup>
                                  );
                                })()}
                              </select>
                              <button type="button" className="sa-btn primary" onClick={handleAddStudentSubject} disabled={subjectBusy || !newStudentSubjectId}>{subjectBusy ? '…' : 'Add'}</button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                    {!editingId && <p className="sa-form-note"><AlertCircle size={14} /> For a full enrollment with guardian, medical, and photo, use "Enroll Student" instead.</p>}
                  </>
                )}
                {(userForm.role === 'instructor' || userForm.role === 'tutor' || editingUser?.role === 'instructor' || editingUser?.role === 'tutor') && (
                  <>
                    <div className="sa-form-group">
                      <label>Department</label>
                      <select value={userForm.departmentId || ''} onChange={e => setUserForm({ ...userForm, departmentId: e.target.value })}>
                        <option value="">— Unassigned —</option>
                        {departments.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}
                      </select>
                    </div>
                    {editingId && (
                      <div className="sa-section-box">
                        <div className="sa-section-title"><Users size={14} /> Class Teacher Role</div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 8 }}>
                          <input type="checkbox" checked={!!userForm.isClassTeacher} onChange={e => setUserForm({ ...userForm, isClassTeacher: e.target.checked, classTeacherStreamId: e.target.checked ? userForm.classTeacherStreamId : '' })} />
                          Assign as class teacher
                        </label>
                        {userForm.isClassTeacher && (
                          <div className="sa-form-group" style={{ marginTop: 8 }}>
                            <label>Class + Stream</label>
                            <select value={userForm.classTeacherStreamId || ''} onChange={e => setUserForm({ ...userForm, classTeacherStreamId: e.target.value })}>
                              <option value="">— Select Class + Stream —</option>
                              {streams.map(s => <option key={s._id} value={s._id}>{s.classId?.name} {s.name}</option>)}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                    {editingId && editingInstructorProfile && (
                      <div className="sa-section-box">
                        <div className="sa-section-title"><BookMarked size={14} /> Teaching Assignments</div>
                        <div className="sa-subject-list">
                          {(editingInstructorProfile.teachings || []).length === 0 ? (
                            <p className="sa-subject-empty">No teaching assignments yet.</p>
                          ) : (
                            editingInstructorProfile.teachings.map((t) => (
                              <div className="sa-subject-row" key={t.classSubjectId}>
                                <div className="sa-subject-info">
                                  <b>{t.subjectName}</b>
                                  {t.subjectCode && <span className="sa-subject-code">{t.subjectCode}</span>}
                                  <span className="sa-subject-context">{t.className} {t.streamName}</span>
                                </div>
                                <button type="button" className="sa-subject-remove" onClick={() => handleRemoveTeaching(t.classSubjectId)} disabled={teachingBusy}><X size={14} /></button>
                              </div>
                            ))
                          )}
                        </div>
                        <div className="sa-subject-add">
                          <label>Assign a new subject</label>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <select value={newTeachingStreamId} onChange={(e) => { setNewTeachingStreamId(e.target.value); setNewTeachingSubjectId(''); }} style={{ flex: 1, minWidth: 150 }}>
                              <option value="">— Stream —</option>
                              {streams.map(s => <option key={s._id} value={s._id}>{s.classId?.name} {s.name}</option>)}
                            </select>
                            <select value={newTeachingSubjectId} onChange={(e) => setNewTeachingSubjectId(e.target.value)} disabled={!newTeachingStreamId} style={{ flex: 1, minWidth: 150 }}>
                              <option value="">— Subject —</option>
                              {subjects.map(s => <option key={s._id} value={s._id}>{s.name}{s.code ? ` (${s.code})` : ''}</option>)}
                            </select>
                            <button type="button" className="sa-btn primary" onClick={handleAddTeaching} disabled={teachingBusy || !newTeachingStreamId || !newTeachingSubjectId}>{teachingBusy ? '…' : 'Assign'}</button>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
                {userForm.role !== 'student' && userForm.role !== 'instructor' && userForm.role !== 'tutor' && editingUser?.role !== 'student' && editingUser?.role !== 'instructor' && editingUser?.role !== 'tutor' && (
                  <div className="sa-form-group">
                    <label>Department</label>
                    <select value={userForm.departmentId || ''} onChange={e => setUserForm({ ...userForm, departmentId: e.target.value })}>
                      <option value="">— Unassigned —</option>
                      {departments.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}
                    </select>
                  </div>
                )}
                {!editingId && <p className="sa-form-note"><AlertCircle size={14} /> User will receive an email with login credentials.</p>}
              </>
            )}

            {modalType === 'subject' && (
              <>
                <div className="sa-form-group"><label>Subject Name</label><input type="text" required value={subjectForm.name} onChange={e => setSubjectForm({...subjectForm, name: e.target.value})} /></div>
                <div className="sa-form-group"><label>Code</label><input type="text" required value={subjectForm.code} onChange={e => setSubjectForm({...subjectForm, code: e.target.value})} /></div>
              </>
            )}
            {modalType === 'class' && (<div className="sa-form-group"><label>Class Name</label><input type="text" required value={classForm.name} onChange={e => setClassForm({...classForm, name: e.target.value})} placeholder="e.g. Form 3" /></div>)}
            {modalType === 'stream' && (
              <>
                <div className="sa-form-group">
                  <label>Class</label>
                  <select required value={streamForm.classId} onChange={e => setStreamForm({...streamForm, classId: e.target.value})}>
                    <option value="">-- Select Class --</option>
                    {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="sa-form-group"><label>Stream Name</label><input type="text" required value={streamForm.name} onChange={e => setStreamForm({...streamForm, name: e.target.value})} placeholder="e.g. East" /></div>
              </>
            )}
            {modalType === 'department' && (
              <>
                <div className="sa-form-group"><label>Department Name</label><input type="text" required value={departmentForm.name} onChange={e => setDepartmentForm({...departmentForm, name: e.target.value})} placeholder="e.g. Humanities" /></div>
                <div className="sa-form-group"><label>Description (optional)</label><input type="text" value={departmentForm.description} onChange={e => setDepartmentForm({...departmentForm, description: e.target.value})} placeholder="Brief description" /></div>
              </>
            )}
            {modalType === 'compulsory' && (
              <div className="sa-form-group">
                <label>Select Subjects (Ctrl+Click for multiple)</label>
                <p style={{ fontSize: '12px', color: 'var(--sa-muted)', marginBottom: '8px' }}>These subjects will be mandated for every student in the school.</p>
                <select multiple required value={compulsoryForm.subjectIds} onChange={e => setCompulsoryForm({ subjectIds: Array.from(e.target.selectedOptions, o => o.value) })} style={{ height: '150px' }}>
                  {subjects.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                </select>
              </div>
            )}
            {modalType === 'cluster' && (
              <>
                <div className="sa-form-group">
                  <label>Class</label>
                  <select required value={clusterForm.classId} onChange={e => setClusterForm({...clusterForm, classId: e.target.value})}>
                    <option value="">-- Select Class --</option>
                    {classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="sa-form-group"><label>Cluster Name</label><input type="text" required value={clusterForm.name} onChange={e => setClusterForm({...clusterForm, name: e.target.value})} placeholder="e.g. Humanities" /></div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="sa-form-group"><label>Min Picks</label><input type="number" min="1" required value={clusterForm.minSelections} onChange={e => setClusterForm({...clusterForm, minSelections: Number(e.target.value)})} /></div>
                  <div className="sa-form-group"><label>Max Picks</label><input type="number" min="1" required value={clusterForm.maxSelections} onChange={e => setClusterForm({...clusterForm, maxSelections: Number(e.target.value)})} /></div>
                </div>
                <div className="sa-form-group">
                  <label>Subjects (Ctrl+Click for multiple)</label>
                  <select multiple required value={clusterForm.subjectIds} onChange={e => setClusterForm({...clusterForm, subjectIds: Array.from(e.target.selectedOptions, o => o.value)})} style={{ height: '100px' }}>
                    {subjects.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                  </select>
                </div>
              </>
            )}
            <div className="sa-modal-footer" style={{ marginTop: '24px' }}>
              <button type="button" className="sa-btn secondary" onClick={() => { setModalOpen(false); setEditingUser(null); setEditingStudentProfile(null); setEditingInstructorProfile(null); }}>Cancel</button>
              <button type="submit" className="sa-btn primary" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}

      {/* ANNOUNCEMENT VIEW MODAL */}
      {viewingAnn && (
        <div className="sa-modal-backdrop" onClick={() => setViewingAnn(null)}>
          <div className="sa-modal sa-ann-view-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sa-modal-header">
              <div>
                <div className="sa-ann-view-eyebrow">
                  {viewingAnn.schoolId ? 'SCHOOL ANNOUNCEMENT' : 'ORGANIZATION ANNOUNCEMENT'}
                  {viewingAnn.priority && viewingAnn.priority !== 'normal' && (
                    <span className={`sa-ann-badge ${viewingAnn.priority}`}>{viewingAnn.priority.toUpperCase()}</span>
                  )}
                </div>
                <h2>{viewingAnn.title}</h2>
                <div className="sa-ann-view-meta">
                  <Calendar size={12} /> {fmtDateTime(viewingAnn.createdAt)}
                  {viewingAnn.createdBy?.name && <> · {viewingAnn.createdBy.name}</>}
                </div>
              </div>
              <button type="button" className="sa-icon-btn" onClick={() => setViewingAnn(null)}><X size={20} /></button>
            </div>
            <div className="sa-ann-view-content">{viewingAnn.content}</div>
            {(viewingAnn.attachments || []).length > 0 && (
              <div className="sa-ann-view-attachments">
                <div className="sa-ann-view-att-label">Attachments</div>
                <div className="sa-ann-view-att-list">
                  {(viewingAnn.attachments || []).map((a, i) => (
                    isImage(a.mimeType) ? (
                      <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="sa-ann-view-image">
                        <img src={a.url} alt={a.fileName} loading="lazy"
                          onError={(e) => { e.currentTarget.parentElement.classList.add('broken'); }} />
                        <span className="sa-ann-view-img-label">{a.fileName}</span>
                      </a>
                    ) : (
                      <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="sa-ann-view-doc">
                        <File size={16} />
                        <div>
                          <b>{a.fileName}</b>
                          <span>{fmtBytes(a.size)}</span>
                        </div>
                        <ExternalLink size={12} />
                      </a>
                    )
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* NEW: CREATE/EDIT ANNOUNCEMENT MODAL */}
      {annModalOpen && (
        <div className="sa-modal-backdrop">
          <form className="sa-modal sa-modal-tall" onSubmit={handleSubmitAnnouncement}>
            <div className="sa-modal-header">
              <div>
                <div className="sa-ann-view-eyebrow">{editingAnn ? 'EDIT POST' : 'NEW POST'}</div>
                <h2>{editingAnn ? 'Edit School Announcement' : 'New School Announcement'}</h2>
              </div>
              <button type="button" className="sa-icon-btn" onClick={() => setAnnModalOpen(false)}><X size={20} /></button>
            </div>
            {annError && <div className="sa-alert">{annError}</div>}
            <div className="sa-form-group"><label>Title</label><input type="text" required value={annForm.title} onChange={e => setAnnForm({ ...annForm, title: e.target.value })} maxLength={200} /></div>
            <div className="sa-form-group"><label>Content</label><textarea required rows={6} value={annForm.content} onChange={e => setAnnForm({ ...annForm, content: e.target.value })} maxLength={5000} /></div>
            <div className="sa-form-group">
              <label>Priority</label>
              <div className="sa-priority-group">
                {['normal', 'high', 'urgent'].map(p => (
                  <button type="button" key={p} className={`sa-priority-btn ${annForm.priority === p ? 'active ' + p : ''}`} onClick={() => setAnnForm({ ...annForm, priority: p })}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <div className="sa-form-group">
              <label>Attachments</label>
              <div className="sa-upload-zone">
                <input type="file" id="sch-ann-att" hidden onChange={handleAnnFileUpload} accept="image/*,.pdf,.doc,.docx" />
                <label htmlFor="sch-ann-att" className="sa-upload-btn">
                  {uploadingAnnFile ? <div className="sa-ann-spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> : <Upload size={16} />}
                  {uploadingAnnFile ? 'Uploading…' : 'Upload File or Image'}
                </label>
                {annForm.attachments.length > 0 && (
                  <div className="sa-attachment-list">
                    {annForm.attachments.map((a, i) => (
                      <div key={i} className="sa-attachment-chip">
                        {isImage(a.mimeType) ? <ImageIcon size={13} /> : <File size={13} />}
                        <span>{a.fileName}</span>
                        <span className="sa-attachment-meta">{fmtBytes(a.size)}</span>
                        <button type="button" className="sa-attachment-remove" onClick={() => removeAnnAttachment(i)}><X size={11} /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="sa-modal-footer" style={{ marginTop: 24 }}>
              <button type="button" className="sa-btn secondary" onClick={() => setAnnModalOpen(false)}>Cancel</button>
              <button type="submit" className="sa-btn primary" disabled={annSubmitting || uploadingAnnFile}>
                <Send size={15} /> {annSubmitting ? 'Saving…' : editingAnn ? 'Save Changes' : 'Post'}
              </button>
            </div>
          </form>
        </div>
      )}

      <StudentCreateModal
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        onSuccess={() => loadData()}
        classes={classes}
        streams={streams}
      />

      {studentProfileId && (
        <div className="sa-student-profile-overlay">
          <StudentProfile
            studentId={studentProfileId}
            onBack={() => setStudentProfileId(null)}
            onClose={() => setStudentProfileId(null)}
          />
        </div>
      )}

      {instructorProfileId && (
        <div className="sa-student-profile-overlay">
          <InstructorProfile
            instructorId={instructorProfileId}
            onBack={() => setInstructorProfileId(null)}
            onClose={() => setInstructorProfileId(null)}
          />
        </div>
      )}

      {profileOpen && (
        <div className="sa-modal-backdrop" onClick={closeUserProfile}>
          <div className="sa-modal sa-modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="sa-modal-header">
              <h2>User Profile{profileLoading ? ' · Loading…' : ''}</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                {profileData && (
                  <button type="button" className="sa-btn secondary" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => { closeUserProfile(); openEditUser(profileData); }}>
                    <Edit size={13} /> Edit
                  </button>
                )}
                <button type="button" className="sa-icon-btn" onClick={closeUserProfile}><X size={20} /></button>
              </div>
            </div>
            {!profileData ? (
              <div className="sa-empty">Could not load profile.</div>
            ) : (
              <>
                <div className="up-header">
                  <div className="up-avatar">
                    {profileData.photoUrl || profileData.avatar ? (
                      <img src={profileData.photoUrl || profileData.avatar} alt="" />
                    ) : ((profileData.name || 'U').charAt(0).toUpperCase())}
                  </div>
                  <div className="up-identity">
                    <h3>{profileData.name || 'Unknown User'}</h3>
                    <p>{profileData.email}</p>
                    <span className="up-role-badge">{profileData.role}</span>
                  </div>
                </div>
                <div className="up-section">
                  <div className="up-section-title">Basic Information</div>
                  <div className="up-grid">
                    {profileData.role !== 'student' && <div className="up-row"><span className="up-row-label">Department</span><span className="up-row-value">{getDepartmentName(profileData)}</span></div>}
                    <div className="up-row"><span className="up-row-label">Status</span><span className="up-row-value">{profileData.isActive ? 'Active' : 'Disabled'}{profileData.isVerified ? ' · Verified' : ' · Unverified'}</span></div>
                    <div className="up-row"><span className="up-row-label">Account Created</span><span className="up-row-value">{fmtDate(profileData.createdAt)}</span></div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================
// STYLES — original untouched, NEW sections appended
// =========================================================
const css = `
  :root {
    --sa-bg: #f8fafc; --sa-surface: #ffffff; --sa-text: #0f172a; --sa-muted: #64748b;
    --sa-border: #e2e8f0; --sa-primary: #4f46e5; --sa-success: #10b981; --sa-danger: #ef4444;
  }
  .dark { --sa-bg: #0f172a; --sa-surface: #1e293b; --sa-text: #f8fafc; --sa-muted: #94a3b8; --sa-border: #334155; }
  * { box-sizing: border-box; }
  .sa-wrapper { display: flex; min-height: 100vh; background: var(--sa-bg); color: var(--sa-text); font-family: 'Inter', system-ui, sans-serif; transition: background 0.3s, color 0.3s; }
  .sa-sidebar { width: 260px; background: var(--sa-surface); border-right: 1px solid var(--sa-border); display: flex; flex-direction: column; position: fixed; inset-y: 0; left: 0; z-index: 50; transform: translateX(-100%); transition: transform 0.3s ease; }
  @media (min-width: 1024px) { .sa-sidebar { position: static; transform: translateX(0); } }
  .sa-sidebar.open { transform: translateX(0); }
  .sa-brand { display: flex; align-items: center; gap: 12px; padding: 24px; border-bottom: 1px solid var(--sa-border); }
  .sa-logo { width: 40px; height: 40px; background: var(--sa-primary); color: #fff; display: grid; place-items: center; border-radius: 12px; font-weight: 800; font-size: 20px; }
  .sa-brand h1 { font-size: 16px; font-weight: 700; margin: 0; }
  .sa-brand p { font-size: 12px; color: var(--sa-muted); margin: 0; }
  .sa-close-btn { display: none; background: none; border: none; color: var(--sa-muted); cursor: pointer; margin-left: auto; }
  @media (max-width: 1023px) { .sa-close-btn { display: block; } }
  .sa-nav { padding: 20px 16px; flex: 1; overflow-y: auto; }
  .sa-nav-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--sa-muted); margin-bottom: 12px; padding-left: 12px; }
  .sa-nav-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px; border: none; background: none; border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--sa-muted); cursor: pointer; transition: all 0.2s; margin-bottom: 4px; text-align: left; }
  .sa-nav-item:hover { background: var(--sa-bg); color: var(--sa-text); }
  .sa-nav-item.active { background: var(--sa-primary); color: #fff; }
  .sa-sidebar-bottom { padding: 20px; border-top: 1px solid var(--sa-border); }
  .sa-user-mini { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .sa-avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--sa-border); display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .sa-user-mini p { font-size: 13px; font-weight: 600; margin: 0; }
  .sa-user-mini span { font-size: 11px; color: var(--sa-muted); }
  .sa-logout { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; background: none; border: 1px solid var(--sa-border); border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--sa-muted); cursor: pointer; }
  .sa-logout:hover { color: var(--sa-danger); border-color: var(--sa-danger); }
  .sa-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .sa-topbar { height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: var(--sa-surface); border-bottom: 1px solid var(--sa-border); }
  .sa-topbar-left { display: flex; align-items: center; gap: 16px; }
  .sa-menu-btn { display: block; background: none; border: none; color: var(--sa-text); cursor: pointer; }
  @media (min-width: 1024px) { .sa-menu-btn { display: none; } }
  .sa-page-title { font-size: 18px; font-weight: 700; margin: 0; }
  .sa-topbar-right { display: flex; align-items: center; gap: 16px; }
  .sa-icon-btn { background: none; border: none; color: var(--sa-muted); cursor: pointer; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; }
  .sa-icon-btn:hover { background: var(--sa-bg); }
  .sa-profile-pic { width: 36px; height: 36px; border-radius: 50%; background: var(--sa-primary); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .sa-content { padding: 24px; flex: 1; overflow-y: auto; }
  .sa-card { background: var(--sa-surface); border: 1px solid var(--sa-border); border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
  .sa-card-title { font-size: 16px; font-weight: 700; margin: 0 0 20px 0; }
  .sa-grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin-bottom: 24px; }
  .kpi-card { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 0; }
  .kpi-icon { width: 48px; height: 48px; border-radius: 12px; background: #e0e7ff; color: var(--sa-primary); display: grid; place-items: center; }
  .dark .kpi-icon { background: #312e81; color: #a5b4fc; }
  .kpi-title { font-size: 13px; color: var(--sa-muted); margin: 0 0 4px 0; font-weight: 500; }
  .kpi-value { font-size: 24px; font-weight: 800; margin: 0; }
  .kpi-note { font-size: 11px; color: var(--sa-muted); margin: 4px 0 0 0; }
  .sa-grid-charts { display: grid; grid-template-columns: 1fr; gap: 24px; }
  @media (min-width: 1024px) { .sa-grid-charts { grid-template-columns: 1fr 1fr; } }
  .sa-chart-container { position: relative; width: 100%; height: 250px; }
  .sa-table-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 16px; }
  .sa-filters { display: flex; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
  .sa-search-box { display: flex; align-items: center; gap: 8px; background: var(--sa-bg); border: 1px solid var(--sa-border); padding: 8px 12px; border-radius: 8px; flex: 1; min-width: 200px; }
  .sa-search-box input { border: none; background: none; outline: none; color: var(--sa-text); width: 100%; font-size: 14px; }
  .sa-filters select { padding: 8px 12px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-surface); color: var(--sa-text); outline: none; }
  .sa-table-wrapper { overflow-x: auto; }
  .sa-table { width: 100%; border-collapse: collapse; text-align: left; }
  .sa-table th { padding: 12px 16px; font-size: 12px; font-weight: 700; color: var(--sa-muted); border-bottom: 2px solid var(--sa-border); text-transform: uppercase; }
  .sa-table td { padding: 16px; font-size: 14px; border-bottom: 1px solid var(--sa-border); }
  .sa-table tr:last-child td { border-bottom: none; }
  .sa-empty { text-align: center; padding: 40px !important; color: var(--sa-muted); font-size: 14px; }
  .sa-role-select { padding: 6px 10px; border-radius: 6px; border: 1px solid var(--sa-border); background: var(--sa-bg); color: var(--sa-text); font-size: 13px; outline: none; cursor: pointer; }
  .sa-actions { display: flex; gap: 8px; }
  .sa-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .sa-badge.success { background: #d1fae5; color: #065f46; }
  .sa-badge.danger { background: #fee2e2; color: #991b1b; }
  .sa-badge.neutral { background: var(--sa-bg); color: var(--sa-text); }
  .dark .sa-badge.success { background: #064e3b; color: #34d399; }
  .dark .sa-badge.danger { background: #7f1d1d; color: #f87171; }
  .sa-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; transition: 0.2s; }
  .sa-btn.primary { background: var(--sa-primary); color: #fff; }
  .sa-btn.primary:hover { background: #4338ca; }
  .sa-btn.secondary { background: var(--sa-bg); color: var(--sa-text); }
  .sa-btn:disabled { opacity: 0.6; cursor: not-allowed; }
  .sa-modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.5); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 100; padding: 20px; }
  .sa-modal { background: var(--sa-surface); border-radius: 16px; padding: 32px; width: 100%; max-width: 450px; }
  .sa-modal.sa-modal-tall { max-height: calc(100vh - 40px); overflow-y: auto; }
  .sa-modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  .sa-modal-header h2 { font-size: 20px; font-weight: 800; margin: 0; }
  .sa-form-group { margin-bottom: 16px; }
  .sa-form-group label { display: block; font-size: 13px; font-weight: 600; color: var(--sa-muted); margin-bottom: 6px; }
  .sa-form-group input, .sa-form-group select, .sa-form-group textarea { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-bg); color: var(--sa-text); font-size: 14px; outline: none; font-family: inherit; }
  .sa-form-group input:focus, .sa-form-group select:focus, .sa-form-group textarea:focus { border-color: var(--sa-primary); }
  .sa-form-group textarea { resize: vertical; min-height: 100px; }
  .sa-form-note { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--sa-muted); background: var(--sa-bg); padding: 12px; border-radius: 8px; margin-bottom: 24px; }
  .sa-modal-footer { display: flex; justify-content: flex-end; gap: 12px; }
  .sa-alert { background: #fee2e2; color: #991b1b; padding: 12px; border-radius: 8px; font-size: 13px; margin-bottom: 16px; }
  .sa-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 40; }
  .acad-sub-tabs { display: flex; gap: 8px; margin-bottom: 24px; border-bottom: 1px solid var(--sa-border); padding-bottom: 12px; flex-wrap: wrap; }
  .acad-sub-tab { padding: 8px 16px; border-radius: 8px; border: none; background: none; cursor: pointer; font-size: 14px; font-weight: 600; color: var(--sa-muted); }
  .acad-sub-tab.active { background: var(--sa-primary); color: #fff; }
  .user-cat-tabs { display: flex; gap: 8px; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--sa-border); flex-wrap: wrap; }
  .user-cat-tab { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--sa-border); background: var(--sa-surface); cursor: pointer; font-size: 13px; font-weight: 600; color: var(--sa-text); transition: all 0.15s ease; }
  .user-cat-tab:hover { background: var(--sa-bg); border-color: var(--sa-primary); }
  .user-cat-tab.active { background: var(--sa-primary); color: #fff; border-color: var(--sa-primary); }
  .user-cat-count { padding: 2px 8px; border-radius: 999px; background: var(--sa-bg); color: var(--sa-muted); font-size: 11px; font-weight: 700; min-width: 22px; text-align: center; }
  .user-cat-tab.active .user-cat-count { background: rgba(255,255,255,0.25); color: #fff; }
  .sa-table tr.sa-row-clickable { cursor: pointer; transition: background 0.12s ease; }
  .sa-table tr.sa-row-clickable:hover { background: var(--sa-bg); }
  .user-cell-with-avatar { display: flex; align-items: center; gap: 10px; min-width: 180px; }
  .row-avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--sa-primary); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 12px; overflow: hidden; flex-shrink: 0; }
  .row-avatar img { width: 100%; height: 100%; object-fit: cover; }
  .sa-modal.sa-modal-wide { max-width: 640px; max-height: calc(100vh - 40px); overflow-y: auto; }
  .up-header { display: flex; gap: 16px; align-items: center; padding-bottom: 16px; border-bottom: 1px solid var(--sa-border); margin-bottom: 20px; }
  .up-avatar { width: 64px; height: 64px; border-radius: 16px; background: var(--sa-primary); color: #fff; display: grid; place-items: center; font-size: 24px; font-weight: 800; overflow: hidden; flex-shrink: 0; }
  .up-avatar img { width: 100%; height: 100%; object-fit: cover; }
  .up-identity { display: grid; gap: 4px; min-width: 0; }
  .up-identity h3 { margin: 0; font-size: 18px; font-weight: 800; color: var(--sa-text); overflow: hidden; text-overflow: ellipsis; }
  .up-identity p { margin: 0; font-size: 12px; color: var(--sa-muted); word-break: break-all; }
  .up-role-badge { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; background: var(--sa-primary); color: #fff; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 4px; justify-self: start; }
  .up-section { margin-bottom: 20px; }
  .up-section-title { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--sa-muted); margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid var(--sa-border); }
  .up-grid { display: grid; gap: 4px; }
  .up-row { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; font-size: 12px; border-bottom: 1px dashed var(--sa-border); }
  .up-row:last-child { border-bottom: none; }
  .up-row-label { color: var(--sa-muted); font-weight: 600; flex-shrink: 0; }
  .up-row-value { color: var(--sa-text); font-weight: 600; text-align: right; word-break: break-word; }
  .sa-student-profile-overlay { position: fixed; inset: 0; z-index: 150; background: var(--sa-bg); color: var(--sa-text); overflow-y: auto; }
  .sa-section-box { background: var(--sa-bg); border: 1px solid var(--sa-border); border-radius: 12px; padding: 14px; margin-bottom: 16px; }
  .sa-section-title { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: var(--sa-text); margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid var(--sa-border); }
  .sa-subject-list { display: grid; gap: 6px; margin-bottom: 12px; }
  .sa-subject-empty { font-size: 12px; color: var(--sa-muted); font-style: italic; margin: 0; }
  .sa-subject-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; background: var(--sa-surface); border: 1px solid var(--sa-border); border-radius: 8px; font-size: 12px; }
  .sa-subject-info { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; }
  .sa-subject-info b { color: var(--sa-text); font-weight: 700; }
  .sa-subject-code { font-size: 10px; font-weight: 800; color: var(--sa-muted); background: var(--sa-bg); padding: 2px 6px; border-radius: 999px; letter-spacing: .04em; }
  .sa-subject-badge { font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 999px; text-transform: uppercase; }
  .sa-subject-badge.mandatory { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
  .sa-subject-badge.optional { background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; }
  .dark .sa-subject-badge.mandatory { background: #1e3a8a; color: #93c5fd; border-color: #1d4ed8; }
  .dark .sa-subject-badge.optional { background: #064e3b; color: #34d399; border-color: #047857; }
  .sa-subject-context { font-size: 10px; color: var(--sa-muted); font-weight: 600; }
  .sa-subject-remove { width: 26px; height: 26px; border-radius: 6px; border: 1px solid var(--sa-border); background: var(--sa-surface); color: var(--sa-danger); cursor: pointer; display: grid; place-items: center; flex-shrink: 0; }
  .sa-subject-remove:hover:not(:disabled) { background: #fef2f2; border-color: var(--sa-danger); }
  .sa-subject-remove:disabled { opacity: .5; cursor: not-allowed; }
  .sa-subject-add { display: grid; gap: 6px; margin-top: 8px; padding-top: 12px; border-top: 1px dashed var(--sa-border); }
  .sa-subject-add label { font-size: 11px; font-weight: 700; color: var(--sa-muted); text-transform: uppercase; letter-spacing: .04em; }
  .sa-subject-add select { padding: 8px 10px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-surface); color: var(--sa-text); font-size: 13px; outline: none; }
  .sa-cluster-group { margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px dashed var(--sa-border); }
  .sa-cluster-group:last-child { border-bottom: none; padding-bottom: 0; margin-bottom: 6px; }
  .sa-cluster-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; background: var(--sa-bg); border-radius: 6px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: var(--sa-muted); margin-bottom: 6px; }
  .sa-cluster-header span:first-child { color: var(--sa-text); }
  .sa-cluster-count { font-size: 10px; padding: 2px 8px; border-radius: 999px; font-weight: 800; white-space: nowrap; }
  .sa-cluster-count.ok { background: #dbeafe; color: #1e40af; }
  .sa-cluster-count.under { background: #fef3c7; color: #92400e; }
  .sa-cluster-count.full { background: #d1fae5; color: #065f46; }
  .dark .sa-cluster-count.ok { background: #1e3a8a; color: #93c5fd; }
  .dark .sa-cluster-count.under { background: #78350f; color: #fbbf24; }
  .dark .sa-cluster-count.full { background: #064e3b; color: #34d399; }

  /* ===============================================
     NEW: Announcements UI
     =============================================== */
  .sa-ann-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  .sa-ann-tabs { display: flex; gap: 8px; padding: 6px; background: var(--sa-bg); border: 1px solid var(--sa-border); border-radius: 12px; margin-bottom: 20px; flex-wrap: wrap; }
  .sa-ann-tab { flex: 1; min-width: 160px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 14px; border-radius: 8px; border: none; background: transparent; font-size: 13px; font-weight: 700; color: var(--sa-muted); cursor: pointer; transition: all 0.15s; }
  .sa-ann-tab:hover { color: var(--sa-text); background: var(--sa-surface); }
  .sa-ann-tab.active { background: var(--sa-primary); color: #fff; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.25); }
  .sa-ann-count { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: rgba(255,255,255,0.25); }
  .sa-ann-tab:not(.active) .sa-ann-count { background: var(--sa-surface); color: var(--sa-muted); }
  .sa-ann-grid { display: grid; gap: 14px; }
  .sa-ann-wrap { position: relative; }
  .sa-ann-wrap .sa-ann-actions { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; z-index: 2; }
  .sa-ann-action { width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-surface); color: var(--sa-muted); cursor: pointer; display: grid; place-items: center; transition: all 0.15s; }
  .sa-ann-action:hover { color: var(--sa-primary); border-color: var(--sa-primary); }
  .sa-ann-action.danger:hover { color: var(--sa-danger); border-color: var(--sa-danger); }
  .sa-ann-card { position: relative; display: grid; grid-template-columns: 4px 1fr; background: var(--sa-surface); border: 1px solid var(--sa-border); border-radius: 14px; overflow: hidden; cursor: pointer; transition: all 0.2s; }
  .sa-ann-card:hover { border-color: rgba(79, 70, 229, 0.35); box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08); transform: translateY(-1px); }
  .sa-ann-accent { background: var(--sa-primary); }
  .sa-ann-card.priority-high .sa-ann-accent { background: #f59e0b; }
  .sa-ann-card.priority-urgent .sa-ann-accent { background: var(--sa-danger); }
  .sa-ann-body { padding: 16px 18px; min-width: 0; }
  .sa-ann-badges { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
  .sa-ann-badge { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; padding: 3px 9px; border-radius: 999px; display: inline-flex; align-items: center; gap: 4px; }
  .sa-ann-badge.high { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
  .sa-ann-badge.urgent { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
  .sa-ann-badge.subtle { background: var(--sa-bg); color: var(--sa-muted); border: 1px solid var(--sa-border); }
  .dark .sa-ann-badge.high { background: #422006; color: #fbbf24; border-color: #78350f; }
  .dark .sa-ann-badge.urgent { background: #450a0a; color: #fca5a5; border-color: #7f1d1d; }
  .sa-ann-title { margin: 0 0 6px; font-size: 16px; font-weight: 800; letter-spacing: -0.01em; color: var(--sa-text); }
  .sa-ann-snippet { margin: 0 0 10px; font-size: 13px; color: var(--sa-muted); line-height: 1.5; }
  .sa-ann-thumbs { display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; }
  .sa-ann-thumb { width: 60px; height: 60px; border-radius: 8px; overflow: hidden; border: 1px solid var(--sa-border); background: var(--sa-bg); }
  .sa-ann-thumb img { width: 100%; height: 100%; object-fit: cover; }
  .sa-ann-thumb-more { width: 60px; height: 60px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-bg); display: grid; place-items: center; font-size: 11px; font-weight: 700; color: var(--sa-muted); }
  .sa-ann-meta-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; font-size: 11px; color: var(--sa-muted); }
  .sa-ann-meta-row span { display: inline-flex; align-items: center; gap: 4px; }

  .sa-ann-empty { padding: 60px 20px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--sa-muted); }
  .sa-ann-empty svg { color: var(--sa-primary); opacity: 0.6; }
  .sa-ann-empty b { font-size: 14px; color: var(--sa-text); }
  .sa-ann-empty p { margin: 0; font-size: 12px; max-width: 380px; }
  .sa-ann-spinner { width: 24px; height: 24px; border: 3px solid var(--sa-border); border-top-color: var(--sa-primary); border-radius: 50%; animation: saSpin 0.8s linear infinite; margin-bottom: 8px; }
  @keyframes saSpin { to { transform: rotate(360deg); } }

  /* Announcement view modal */
  .sa-modal.sa-ann-view-modal { max-width: 680px; max-height: calc(100vh - 40px); overflow-y: auto; }
  .sa-ann-view-eyebrow { display: flex; align-items: center; gap: 8px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; color: var(--sa-primary); margin-bottom: 6px; }
  .sa-ann-view-meta { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--sa-muted); margin-top: 6px; flex-wrap: wrap; }
  .sa-ann-view-content { font-size: 14px; line-height: 1.7; color: var(--sa-text); white-space: pre-wrap; margin-bottom: 20px; padding: 16px; background: var(--sa-bg); border-radius: 10px; border: 1px solid var(--sa-border); }
  .sa-ann-view-attachments { padding-top: 16px; border-top: 1px dashed var(--sa-border); }
  .sa-ann-view-att-label { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: var(--sa-muted); margin-bottom: 10px; }
  .sa-ann-view-att-list { display: grid; gap: 8px; }
  .sa-ann-view-image { display: block; position: relative; border-radius: 10px; overflow: hidden; border: 1px solid var(--sa-border); aspect-ratio: 16/9; max-width: 400px; background: var(--sa-bg); }
  .sa-ann-view-image img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .sa-ann-view-image.broken img { display: none; }
  .sa-ann-view-img-label { position: absolute; bottom: 6px; left: 6px; background: rgba(15, 23, 42, 0.75); color: #fff; font-size: 10px; padding: 3px 8px; border-radius: 6px; font-weight: 600; }
  .sa-ann-view-doc { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border: 1px solid var(--sa-border); background: var(--sa-bg); border-radius: 10px; text-decoration: none; color: var(--sa-text); transition: all 0.15s; }
  .sa-ann-view-doc:hover { border-color: var(--sa-primary); }
  .sa-ann-view-doc div { flex: 1; min-width: 0; }
  .sa-ann-view-doc b { display: block; font-size: 12px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sa-ann-view-doc span { font-size: 10px; color: var(--sa-muted); }

  /* Priority buttons & upload zone in modal */
  .sa-priority-group { display: flex; gap: 8px; }
  .sa-priority-btn { flex: 1; padding: 9px 12px; border-radius: 8px; border: 1px solid var(--sa-border); background: var(--sa-bg); color: var(--sa-text); font-size: 12px; font-weight: 700; cursor: pointer; transition: all 0.15s; }
  .sa-priority-btn:hover { border-color: var(--sa-primary); }
  .sa-priority-btn.active.normal { background: rgba(79, 70, 229, 0.1); border-color: var(--sa-primary); color: var(--sa-primary); }
  .sa-priority-btn.active.high { background: #fffbeb; border-color: #f59e0b; color: #92400e; }
  .sa-priority-btn.active.urgent { background: #fef2f2; border-color: var(--sa-danger); color: #991b1b; }
  .sa-upload-zone { display: grid; gap: 10px; }
  .sa-upload-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border: 1.5px dashed var(--sa-border); border-radius: 9px; background: var(--sa-bg); color: var(--sa-muted); font-size: 12px; font-weight: 700; cursor: pointer; transition: all 0.15s; justify-self: start; }
  .sa-upload-btn:hover { border-color: var(--sa-primary); color: var(--sa-primary); }
  .sa-attachment-list { display: flex; flex-wrap: wrap; gap: 6px; }
  .sa-attachment-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; background: var(--sa-bg); border: 1px solid var(--sa-border); border-radius: 8px; font-size: 12px; color: var(--sa-text); }
  .sa-attachment-meta { font-size: 10px; color: var(--sa-muted); }
  .sa-attachment-remove { background: none; border: none; color: var(--sa-danger); cursor: pointer; display: grid; place-items: center; padding: 2px; border-radius: 4px; }
  .sa-attachment-remove:hover { background: #fef2f2; }

  @media (max-width: 560px) {
    .sa-modal.sa-modal-wide { padding: 20px; }
    .up-header { flex-direction: column; text-align: center; }
    .up-role-badge { justify-self: center; }
    .sa-ann-grid { grid-template-columns: 1fr; }
    .sa-ann-tab { min-width: 120px; font-size: 12px; }
  }
`;