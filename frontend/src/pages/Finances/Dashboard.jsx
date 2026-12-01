import { useState, useEffect } from 'react';
import { 
  Wallet, TrendingUp, TrendingDown, DollarSign, LayoutDashboard, 
  Bell, Menu, X, Moon, Sun, LogOut, Printer, Plus, FileText, Settings, Users
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, 
  ResponsiveContainer, PieChart, Pie, Cell 
} from 'recharts';
import { secureFetch } from '../../auth/authApi';
import FinanceWorkflows from './FinanceWorkflows';

const DEFAULT_FINANCE_SETTINGS = {
  receiptPrefix: 'RCP',
  paymentMethods: ['Cash', 'M-Pesa', 'Bank Transfer'],
  defaultPaymentMethod: 'M-Pesa',
};

// =========================================================
// SAFE API FETCHERS
// =========================================================
const fetchStats = async () => {
  try {
    const res = await secureFetch('/api/finance/stats');
    if (!res.ok) return { totalCollected: 0, totalExpenses: 0, netIncome: 0, outstanding: 0 };
    return await res.json();
  } catch { return { totalCollected: 0, totalExpenses: 0, netIncome: 0, outstanding: 0 }; }
};

const fetchTransactions = async () => {
  try {
    const res = await secureFetch('/api/finance/transactions');
    if (!res.ok) return [];
    return await res.json();
  } catch { return []; }
};

const fetchChartData = async () => {
  try {
    const res = await secureFetch('/api/finance/charts');
    if (!res.ok) return [];
    return await res.json();
  } catch { return []; }
};

// =========================================================
// COMPONENTS
// =========================================================
const KPICard = ({ title, value, icon: Icon, note, isNegative }) => (
  <div className="fn-card kpi-card">
    <div className="kpi-icon" style={{ 
      background: isNegative ? '#fee2e2' : '#e0e7ff', 
      color: isNegative ? '#ef4444' : '#4f46e5' 
    }}>
      <Icon size={22} />
    </div>
    <div>
      <p className="kpi-title">{title}</p>
      <h3 className="kpi-value">KES {value.toLocaleString()}</h3>
      {note && <p className="kpi-note">{note}</p>}
    </div>
  </div>
);

const ReceiptModal = ({ tx, onClose }) => {
  if (!tx) return null;
  return (
    <div className="fn-modal-backdrop">
      <div className="fn-modal receipt-modal">
        <div className="receipt-header">
          <div>
            <h2>SomeshaKakuma</h2>
            <p>Official Financial Receipt</p>
          </div>
          <button onClick={onClose} className="fn-icon-btn"><X size={20} /></button>
        </div>
        <div className="receipt-body">
          <div className="receipt-row"><span>Receipt No:</span> <b>{tx.receiptNo}</b></div>
          <div className="receipt-row"><span>Date:</span> <b>{new Date(tx.date).toLocaleDateString()}</b></div>
          <div className="receipt-row"><span>Description:</span> <b>{tx.description}</b></div>
          {tx.studentName !== 'N/A' && <div className="receipt-row"><span>Student:</span> <b>{tx.studentName}</b></div>}
          <div className="receipt-row"><span>Method:</span> <b>{tx.method}</b></div>
          <div className="receipt-divider"></div>
          <div className="receipt-row amount"><span>Amount Paid:</span> <b>KES {tx.amount.toLocaleString()}</b></div>
        </div>
        <div className="receipt-footer">
          <button className="fn-btn primary" onClick={() => window.print()}>
            <Printer size={16} /> Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
};

export default function FinanceDashboard() {
  const [activeTab, setActiveTab] = useState('overview');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  
  const [stats, setStats] = useState({ totalCollected: 0, totalExpenses: 0, netIncome: 0, outstanding: 0 });
  const [transactions, setTransactions] = useState([]);
  const [chartData, setChartData] = useState([]);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [financeSettings, setFinanceSettings] = useState(DEFAULT_FINANCE_SETTINGS);
  const [settingsError, setSettingsError] = useState('');
  const [transactionError, setTransactionError] = useState('');

  // Modals
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [formData, setFormData] = useState({ amount: '', description: '', method: 'M-Pesa', type: 'Fee' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const user = (() => {
    try { return JSON.parse(localStorage.getItem('user_data') || '{}'); } catch { return {}; }
  })();

  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      try {
        const res = await secureFetch('/api/finance/settings');
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Unable to load finance settings.');
        if (active) {
          const methods = Array.isArray(data.paymentMethods) && data.paymentMethods.length
            ? data.paymentMethods
            : DEFAULT_FINANCE_SETTINGS.paymentMethods;
          const defaultMethod = methods.includes(data.defaultPaymentMethod)
            ? data.defaultPaymentMethod
            : methods[0];
          setFinanceSettings({
            ...DEFAULT_FINANCE_SETTINGS,
            ...data,
            paymentMethods: methods,
            defaultPaymentMethod: defaultMethod,
          });
          setSettingsError('');
        }
      } catch (error) {
        console.error('Failed to load finance settings:', error);
        if (active) setSettingsError(error.message || 'Unable to load finance settings.');
      }
    };
    void loadSettings();
    return () => {
      active = false;
    };
  }, []);

  const loadData = async () => {
    const [sData, txData, cData] = await Promise.all([fetchStats(), fetchTransactions(), fetchChartData()]);
    setStats(sData);
    setTransactions(txData);
    setChartData(cData);
  };

  useEffect(() => { void Promise.resolve().then(loadData); }, []);

  const handleLogout = () => {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user_data');
    window.location.href = '/login';
  };

  const openTransactionModal = (type) => {
    const method = financeSettings.paymentMethods.includes(formData.method)
      ? formData.method
      : financeSettings.defaultPaymentMethod;
    setFormData({ ...formData, type, method });
    setTransactionError('');
    setIsPaymentModalOpen(type === 'Fee');
    setIsExpenseModalOpen(type === 'Expense');
  };

  const handleRecordTransaction = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setTransactionError('');
    try {
      const res = await secureFetch('/api/finance/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, amount: Number(formData.amount) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Unable to save the transaction.');
      setIsPaymentModalOpen(false);
      setIsExpenseModalOpen(false);
      setFormData({
        amount: '',
        description: '',
        method: financeSettings.defaultPaymentMethod,
        type: 'Fee',
      });
      loadData();
    } catch (err) {
      console.error('Failed to record finance transaction:', err);
      setTransactionError(err.message || 'Unable to save the transaction.');
    }
    finally { setIsSubmitting(false); }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'transactions', label: 'Transactions', icon: Wallet },
    { id: 'expenses', label: 'Expenses', icon: TrendingDown },
    { id: 'payroll', label: 'Payroll', icon: Users },
    { id: 'invoices', label: 'Invoices', icon: FileText },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Fallback chart data for empty states
  const safeChartData = chartData.length > 0 ? chartData : [
    { name: 'Month 1', Income: 0, Expenses: 0 },
    { name: 'Month 2', Income: 0, Expenses: 0 },
    { name: 'Month 3', Income: 0, Expenses: 0 },
  ];

  const feePieData = [
    { name: 'Collected', value: stats.totalCollected || 1, color: '#10b981' },
    { name: 'Outstanding', value: stats.outstanding || 0, color: '#ef4444' },
  ];

  return (
    <div className="fn-wrapper">
      <style>{css}</style>

      {isSidebarOpen && <div className="fn-overlay" onClick={() => setIsSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside className={`fn-sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="fn-brand">
          <div className="fn-logo">S</div>
          <div>
            <h1>SomeshaKakuma</h1>
            <p>Finance Portal</p>
          </div>
          <button className="fn-close-btn" onClick={() => setIsSidebarOpen(false)}><X size={20} /></button>
        </div>

        <nav className="fn-nav">
          <p className="fn-nav-label">Finance Menu</p>
          {navItems.map(item => (
            <button 
              key={item.id} 
              className={`fn-nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); }}
            >
              <item.icon size={18} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="fn-sidebar-bottom">
          <div className="fn-user-mini">
            <div className="fn-avatar">{user.name?.charAt(0) || 'F'}</div>
            <div>
              <p>{user.name || 'Finance Officer'}</p>
              <span>{user.email || 'finance@school.ac.ke'}</span>
            </div>
          </div>
          <button className="fn-logout" onClick={handleLogout}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="fn-main">
        <header className="fn-topbar">
          <div className="fn-topbar-left">
            <button className="fn-menu-btn" onClick={() => setIsSidebarOpen(true)}><Menu size={24} /></button>
            <h2 className="fn-page-title">{navItems.find(n => n.id === activeTab)?.label}</h2>
          </div>
          <div className="fn-topbar-right">
            <button className="fn-icon-btn" onClick={() => setIsDark(!isDark)}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <button className="fn-icon-btn"><Bell size={20} /></button>
            <div className="fn-profile-pic">{user.name?.charAt(0) || 'F'}</div>
          </div>
        </header>

        <div className="fn-content">
          {settingsError && <div className="fm-alert error" role="alert">{settingsError}</div>}
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="fn-tab-content">
              <div className="fn-grid-kpi">
                <KPICard title="Total Collected" value={stats.totalCollected} icon={TrendingUp} note="Term to date" />
                <KPICard title="Total Expenses" value={stats.totalExpenses} icon={TrendingDown} isNegative={true} note="Term to date" />
                <KPICard title="Net Income" value={stats.netIncome} icon={DollarSign} note="Collected - Expenses" />
                <KPICard title="Outstanding Fees" value={stats.outstanding} icon={FileText} isNegative={true} note="Pending balance" />
              </div>

              <div className="fn-grid-charts">
                <div className="fn-card">
                  <h3 className="fn-card-title">Revenue vs Expenses (6 Months)</h3>
                  <div className="fn-chart-container">
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={safeChartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--fn-border)" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} />
                        <YAxis axisLine={false} tickLine={false} />
                        <RechartsTooltip cursor={{ fill: 'transparent' }} />
                        <Bar dataKey="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="fn-card">
                  <h3 className="fn-card-title">Fee Collection Progress</h3>
                  <div className="fn-chart-container pie">
                    <ResponsiveContainer width="100%" height={260}>
                      <PieChart>
                        <Pie data={feePieData} innerRadius={70} outerRadius={90} paddingAngle={5} dataKey="value">
                          {feePieData.map((entry, index) => <Cell key={index} fill={entry.color} />)}
                        </Pie>
                        <RechartsTooltip />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="fn-pie-center">
                      <h4>KES {stats.totalCollected.toLocaleString()}</h4>
                      <p>Total Collected</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TRANSACTIONS TAB */}
          {(activeTab === 'transactions' || activeTab === 'expenses') && (
            <div className="fn-card">
              <div className="fn-table-header">
                <div>
                  <h3 className="fn-card-title">Recent Transactions</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--fn-muted)' }}>Record and view all financial activities.</p>
                </div>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <button className="fn-btn secondary" onClick={() => openTransactionModal('Expense')}>
                    <TrendingDown size={16} /> Record Expense
                  </button>
                  <button className="fn-btn primary" onClick={() => openTransactionModal('Fee')}>
                    <Plus size={16} /> Record Payment
                  </button>
                </div>
              </div>

              <div className="fn-table-wrapper">
                <table className="fn-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Receipt No</th>
                      <th>Description</th>
                      <th>Method</th>
                      <th>Amount</th>
                      <th>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.length > 0 ? transactions.map(tx => (
                      <tr key={tx.id}>
                        <td>{new Date(tx.date).toLocaleDateString()}</td>
                        <td><span className="fn-badge neutral">{tx.receiptNo}</span></td>
                        <td>
                          <b>{tx.description}</b>
                          {tx.studentName !== 'N/A' && <div style={{ fontSize: '11px', color: 'var(--fn-muted)' }}>{tx.studentName}</div>}
                        </td>
                        <td>{tx.method}</td>
                        <td style={{ color: tx.type === 'Fee' ? '#10b981' : '#ef4444', fontWeight: 'bold' }}>
                          {tx.type === 'Fee' ? '+' : '-'} KES {tx.amount.toLocaleString()}
                        </td>
                        <td>
                          <button className="fn-btn outline small" onClick={() => setSelectedReceipt(tx)}>
                            <Printer size={14} /> Print
                          </button>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="6" className="fn-empty">No transactions recorded yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* OTHER TABS */}
          {['payroll', 'invoices', 'settings'].includes(activeTab) && (
            <FinanceWorkflows activeTab={activeTab} onSettingsChange={setFinanceSettings} />
          )}
        </div>
      </main>

      {/* RECORD TRANSACTION MODAL */}
      {(isPaymentModalOpen || isExpenseModalOpen) && (
        <div className="fn-modal-backdrop">
          <form className="fn-modal" onSubmit={handleRecordTransaction}>
            <div className="fn-modal-header">
              <h2>{isPaymentModalOpen ? 'Record Fee Payment' : 'Record Expense'}</h2>
              <button type="button" onClick={() => { setIsPaymentModalOpen(false); setIsExpenseModalOpen(false); }} className="fn-icon-btn"><X size={20} /></button>
            </div>

            {transactionError && <div className="fm-alert error" role="alert">{transactionError}</div>}
            <div className="fn-form-group">
              <label>Amount (KES)</label>
              <input type="number" required min="1" value={formData.amount} onChange={e => setFormData({ ...formData, amount: e.target.value })} placeholder="e.g. 5000" />
            </div>
            <div className="fn-form-group">
              <label>Description</label>
              <input type="text" required value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder={isPaymentModalOpen ? "e.g. Term 1 Fees" : "e.g. Office Supplies"} />
            </div>
            <div className="fn-form-group">
              <label>Payment Method</label>
              <select value={formData.method} onChange={e => setFormData({ ...formData, method: e.target.value })}>
                {financeSettings.paymentMethods.map((method) => (
                  <option key={method} value={method}>{method}</option>
                ))}
              </select>
            </div>

            <div className="fn-modal-footer">
              <button type="button" className="fn-btn secondary" onClick={() => { setIsPaymentModalOpen(false); setIsExpenseModalOpen(false); }}>Cancel</button>
              <button type="submit" className="fn-btn primary" disabled={isSubmitting}>{isSubmitting ? 'Saving...' : 'Save Transaction'}</button>
            </div>
          </form>
        </div>
      )}

      {/* RECEIPT MODAL */}
      <ReceiptModal tx={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
    </div>
  );
}

// =========================================================
// STYLES
// =========================================================
const css = `
  :root {
    --fn-bg: #f8fafc;
    --fn-surface: #ffffff;
    --fn-text: #0f172a;
    --fn-muted: #64748b;
    --fn-border: #e2e8f0;
    --fn-primary: #4f46e5;
  }
  .dark {
    --fn-bg: #0f172a;
    --fn-surface: #1e293b;
    --fn-text: #f8fafc;
    --fn-muted: #94a3b8;
    --fn-border: #334155;
  }
  * { box-sizing: border-box; }
  .fn-wrapper { display: flex; min-height: 100vh; background: var(--fn-bg); color: var(--fn-text); font-family: 'Inter', system-ui, sans-serif; transition: background 0.3s, color 0.3s; }
  
  .fn-sidebar { width: 260px; background: var(--fn-surface); border-right: 1px solid var(--fn-border); display: flex; flex-direction: column; position: fixed; inset-y: 0; left: 0; z-index: 50; transform: translateX(-100%); transition: transform 0.3s ease; }
  @media (min-width: 1024px) { .fn-sidebar { position: static; transform: translateX(0); } }
  .fn-sidebar.open { transform: translateX(0); }
  .fn-brand { display: flex; align-items: center; gap: 12px; padding: 24px; border-bottom: 1px solid var(--fn-border); }
  .fn-logo { width: 40px; height: 40px; background: var(--fn-primary); color: #fff; display: grid; place-items: center; border-radius: 12px; font-weight: 800; font-size: 20px; }
  .fn-brand h1 { font-size: 16px; font-weight: 700; margin: 0; }
  .fn-brand p { font-size: 12px; color: var(--fn-muted); margin: 0; }
  .fn-close-btn { display: none; background: none; border: none; color: var(--fn-muted); cursor: pointer; margin-left: auto; }
  @media (max-width: 1023px) { .fn-close-btn { display: block; } }
  
  .fn-nav { padding: 20px 16px; flex: 1; overflow-y: auto; }
  .fn-nav-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--fn-muted); margin-bottom: 12px; padding-left: 12px; }
  .fn-nav-item { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px; border: none; background: none; border-radius: 10px; font-size: 14px; font-weight: 500; color: var(--fn-muted); cursor: pointer; transition: all 0.2s; margin-bottom: 4px; text-align: left; }
  .fn-nav-item:hover { background: var(--fn-bg); color: var(--fn-text); }
  .fn-nav-item.active { background: var(--fn-primary); color: #fff; }
  
  .fn-sidebar-bottom { padding: 20px; border-top: 1px solid var(--fn-border); }
  .fn-user-mini { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .fn-avatar { width: 36px; height: 36px; border-radius: 50%; background: var(--fn-border); display: grid; place-items: center; font-weight: 700; font-size: 14px; }
  .fn-user-mini p { font-size: 13px; font-weight: 600; margin: 0; }
  .fn-user-mini span { font-size: 11px; color: var(--fn-muted); }
  .fn-logout { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; background: none; border: 1px solid var(--fn-border); border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--fn-muted); cursor: pointer; }
  .fn-logout:hover { color: #ef4444; border-color: #ef4444; }

  .fn-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .fn-topbar { height: 72px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; background: var(--fn-surface); border-bottom: 1px solid var(--fn-border); }
  .fn-topbar-left { display: flex; align-items: center; gap: 16px; }
  .fn-menu-btn { display: block; background: none; border: none; color: var(--fn-text); cursor: pointer; }
  @media (min-width: 1024px) { .fn-menu-btn { display: none; } }
  .fn-page-title { font-size: 18px; font-weight: 700; margin: 0; }
  .fn-topbar-right { display: flex; align-items: center; gap: 16px; }
  .fn-icon-btn { background: none; border: none; color: var(--fn-muted); cursor: pointer; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; }
  .fn-icon-btn:hover { background: var(--fn-bg); }
  .fn-profile-pic { width: 36px; height: 36px; border-radius: 50%; background: var(--fn-primary); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 14px; }

  .fn-content { padding: 24px; flex: 1; overflow-y: auto; }
  .fm-alert { padding: 12px 14px; margin-bottom: 14px; border-radius: 10px; font-size: 13px; }
  .fm-alert.error { background: #fee2e2; color: #991b1b; }
  .fm-alert.success { background: #dcfce7; color: #166534; }
  .fn-card { background: var(--fn-surface); border: 1px solid var(--fn-border); border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
  .fn-card-title { font-size: 16px; font-weight: 700; margin: 0 0 20px 0; }

  .fn-grid-kpi { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin-bottom: 24px; }
  .kpi-card { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 0; }
  .kpi-icon { width: 48px; height: 48px; border-radius: 12px; display: grid; place-items: center; }
  .kpi-title { font-size: 13px; color: var(--fn-muted); margin: 0 0 4px 0; font-weight: 500; }
  .kpi-value { font-size: 24px; font-weight: 800; margin: 0; }
  .kpi-note { font-size: 11px; color: var(--fn-muted); margin: 4px 0 0 0; }

  .fn-grid-charts { display: grid; grid-template-columns: 1fr; gap: 24px; }
  @media (min-width: 1024px) { .fn-grid-charts { grid-template-columns: 1fr 1fr; } }
  .fn-chart-container { position: relative; width: 100%; height: 260px; }
  .fn-chart-container.pie { display: flex; justify-content: center; align-items: center; }
  .fn-pie-center { position: absolute; text-align: center; }
  .fn-pie-center h4 { font-size: 18px; font-weight: 800; margin: 0; }
  .fn-pie-center p { font-size: 11px; color: var(--fn-muted); margin: 0; }

  .fn-table-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 16px; }
  .fn-table-wrapper { overflow-x: auto; }
  .fn-table { width: 100%; border-collapse: collapse; text-align: left; }
  .fn-table th { padding: 12px 16px; font-size: 12px; font-weight: 700; color: var(--fn-muted); border-bottom: 2px solid var(--fn-border); text-transform: uppercase; }
  .fn-table td { padding: 16px; font-size: 14px; border-bottom: 1px solid var(--fn-border); }
  .fn-table tr:last-child td { border-bottom: none; }
  .fn-empty { text-align: center; padding: 40px !important; color: var(--fn-muted); font-size: 14px; }

  .fn-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .fn-badge.neutral { background: var(--fn-bg); color: var(--fn-text); border: 1px solid var(--fn-border); }
  
  .fn-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; transition: 0.2s; }
  .fn-btn.primary { background: var(--fn-primary); color: #fff; }
  .fn-btn.primary:hover { background: #4338ca; }
  .fn-btn.secondary { background: var(--fn-bg); color: var(--fn-text); }
  .fn-btn.outline { background: transparent; border: 1px solid var(--fn-border); color: var(--fn-text); }
  .fn-btn.outline:hover { background: var(--fn-bg); }
  .fn-btn.small { padding: 6px 12px; font-size: 12px; }

  .fn-modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.5); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 100; padding: 20px; }
  .fn-modal { background: var(--fn-surface); border-radius: 16px; padding: 32px; width: 100%; max-width: 450px; max-height: 90vh; overflow-y: auto; }
  .fn-modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  .fn-modal-header h2 { font-size: 20px; font-weight: 800; margin: 0; }
  .fn-form-group { margin-bottom: 16px; }
  .fn-form-group label { display: block; font-size: 13px; font-weight: 600; color: var(--fn-muted); margin-bottom: 6px; }
  .fn-form-group input, .fn-form-group select { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--fn-border); background: var(--fn-bg); color: var(--fn-text); font-size: 14px; outline: none; }
  .fn-form-group input:focus, .fn-form-group select:focus { border-color: var(--fn-primary); }
  .fn-modal-footer { display: flex; justify-content: flex-end; gap: 12px; margin-top: 24px; }
  
  .receipt-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 2px dashed var(--fn-border); }
  .receipt-header h2 { font-size: 20px; font-weight: 800; margin: 0; color: var(--fn-primary); }
  .receipt-header p { font-size: 12px; color: var(--fn-muted); margin: 4px 0 0 0; }
  .receipt-body { margin-bottom: 24px; }
  .receipt-row { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 14px; }
  .receipt-row span { color: var(--fn-muted); }
  .receipt-row.amount { font-size: 18px; margin-top: 16px; }
  .receipt-divider { height: 1px; background: var(--fn-border); margin: 16px 0; }
  .receipt-footer { text-align: center; }
  .receipt-footer .fn-btn { width: 100%; justify-content: center; }

  .fn-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 40; }
`;