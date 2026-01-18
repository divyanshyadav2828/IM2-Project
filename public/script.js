const { useState, useEffect, useCallback, createContext, useContext, useRef } = React;

// --- Authentication Context ---
const AuthContext = createContext();

function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(localStorage.getItem('authToken'));
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const storedToken = localStorage.getItem('authToken');
        if (storedToken) {
            setToken(storedToken);
            try {
                const storedUser = localStorage.getItem('user');
                if (storedUser) {
                   setUser(JSON.parse(storedUser));
                }
            } catch (e) {
               console.error("Failed to parse user from storage", e);
               localStorage.clear();
               setToken(null);
               setUser(null);
            }
        }
        setLoading(false);
    }, []);

    const login = async (username, password) => {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.message || 'Login failed.');
        }

        const data = await response.json();
        localStorage.setItem('authToken', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        setToken(data.token);
        setUser(data.user);
    };

    const logout = async () => {
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
        } catch (error) {
            console.error("Failed to notify server of logout:", error);
        } finally {
            localStorage.clear();
            setToken(null);
            setUser(null);
            window.socket?.disconnect();
        }
    };

    const authHeader = { 'Authorization': `Bearer ${token}` };
    const value = { user, login, logout, loading, authHeader, isAuthenticated: !!token, token };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function useAuth() {
    return useContext(AuthContext);
}

// --- Generic API Hook ---
function useApi(endpoint, params = {}) {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const { authHeader, logout, user } = useAuth();

    const fetchData = useCallback(async (queryParams) => {
        if (user?.role !== 'admin') {
            setData([]);
            setLoading(false);
            return;
        }

        setLoading(true);
        setError(null);
        try {
            const queryString = new URLSearchParams(queryParams).toString();
            const url = `${endpoint}${queryString ? `?${queryString}` : ''}`;

            const response = await fetch(url, { headers: authHeader });
            
            if (response.status === 401) {
                logout();
                return;
            }
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.message || `Failed to fetch from ${endpoint}`);
            }
            const result = await response.json();
            setData(result);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [endpoint, JSON.stringify(authHeader), user]);

    useEffect(() => {
         if (user?.role === 'admin') {
            fetchData(params);
         }
    }, [fetchData, JSON.stringify(params), user]);

    return { data, error, loading, refetch: fetchData };
}


// --- UI Components ---
function Modal({ isOpen, onClose, title, children }) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
            <div className="bg-white rounded-lg shadow-xl w-full max-w-lg mx-4">
                <div className="flex items-center justify-between p-4 border-b">
                    <h3 className="text-xl font-semibold">{title}</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    </button>
                </div>
                <div className="p-6">{children}</div>
            </div>
        </div>
    );
}

function Button({ children, ...props }) {
    const baseClasses = "px-4 py-2 font-bold rounded-md transition disabled:opacity-50 disabled:cursor-not-allowed";
    const colorClasses = props.className || 'bg-blue-600 hover:bg-blue-700 text-white';
    return (
        <button {...props} className={`${baseClasses} ${colorClasses}`}>
            {children}
        </button>
    );
}

function Table({ headers, children }) {
     return (
         <div className="overflow-x-auto bg-white rounded-lg shadow">
             <table className="w-full text-sm text-left text-gray-500">
                 <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                     <tr>
                         {headers.map(header => <th key={header} className="px-6 py-3">{header}</th>)}
                     </tr>
                 </thead>
                 <tbody>{children}</tbody>
             </table>
         </div>
     );
}


// --- Management Components ---

function UserManagement() {
    const { data: usersData, error, loading, refetch } = useApi('/api/users');
    const { data: groupsData } = useApi('/api/groups');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentUser, setCurrentUser] = useState(null);
    const { authHeader, logout } = useAuth();
    
    const users = usersData || [];
    const groups = groupsData || [];

    const handleOpenModal = (user = null) => {
        setCurrentUser(user);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setCurrentUser(null);
    };

    const handleSave = async (userData) => {
        const url = currentUser ? `/api/users/${currentUser._id}` : '/api/auth/register';
        const method = currentUser ? 'PUT' : 'POST';

        try {
            const response = await fetch(url, {
                method,
                headers: { ...authHeader, 'Content-Type': 'application/json' },
                body: JSON.stringify(userData),
            });
             if (response.status === 401) { logout(); return; }
            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.message || 'Failed to save user.');
            }
            refetch();
            handleCloseModal();
        } catch (err) {
            alert(err.message);
        }
    };

    const handleDelete = async (userId) => {
        if (window.confirm('Are you sure you want to delete this user?')) {
            try {
                const response = await fetch(`/api/users/${userId}`, { method: 'DELETE', headers: authHeader });
                if (response.status === 401) { logout(); return; }
                if (!response.ok) throw new Error('Failed to delete user.');
                refetch();
            } catch (err) {
                alert(err.message);
            }
        }
    };
    
    if (loading) return <div>Loading users...</div>;
    if (error) return <div className="text-red-500">Error: {error}</div>;

    return (
        <div>
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-3xl font-bold">User Management</h1>
                <Button onClick={() => handleOpenModal()}>Add User</Button>
            </div>

            <Table headers={['Username', 'Role', 'Groups', 'Actions']}>
                {users.map(user => (
                    <tr key={user._id} className="bg-white border-b hover:bg-gray-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{user.username}</td>
                        <td className="px-6 py-4">{user.role}</td>
                        <td className="px-6 py-4">{user.groups.map(g => groups.find(grp => grp._id === g)?.name || '').join(', ')}</td>
                        <td className="px-6 py-4 flex gap-2">
                            <Button onClick={() => handleOpenModal(user)} className="bg-yellow-500 hover:bg-yellow-600 text-white text-xs">Edit</Button>
                            <Button onClick={() => handleDelete(user._id)} className="bg-red-600 hover:bg-red-700 text-white text-xs">Delete</Button>
                        </td>
                    </tr>
                ))}
            </Table>
            
            <UserForm
                isOpen={isModalOpen}
                onClose={handleCloseModal}
                onSave={handleSave}
                user={currentUser}
                groups={groups}
            />
        </div>
    );
}

function UserForm({ isOpen, onClose, onSave, user, groups }) {
    const [formData, setFormData] = useState({});

    useEffect(() => {
        setFormData(user ? { username: user.username, role: user.role, groups: user.groups } : { role: 'student', groups: [] });
    }, [user, isOpen]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleGroupChange = (e) => {
        const selectedOptions = Array.from(e.target.selectedOptions, option => option.value);
        setFormData(prev => ({ ...prev, groups: selectedOptions }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        onSave(formData);
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={user ? 'Edit User' : 'Add User'}>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-sm font-medium">Username</label>
                    <input type="text" name="username" value={formData.username || ''} onChange={handleChange} required className="w-full px-3 py-2 mt-1 border rounded-md"/>
                </div>
                <div>
                    <label className="block text-sm font-medium">Password {user ? '(leave blank to keep unchanged)' : ''}</label>
                    <input type="password" name="password" onChange={handleChange} required={!user} className="w-full px-3 py-2 mt-1 border rounded-md"/>
                </div>
                <div>
                    <label className="block text-sm font-medium">Role</label>
                    <select name="role" value={formData.role || 'student'} onChange={handleChange} className="w-full px-3 py-2 mt-1 border rounded-md">
                        <option value="student">Student</option>
                        <option value="admin">Admin</option>
                    </select>
                </div>
                 <div>
                    <label className="block text-sm font-medium">Groups</label>
                    <select multiple name="groups" value={formData.groups || []} onChange={handleGroupChange} className="w-full px-3 py-2 mt-1 border rounded-md h-32">
                        {groups.map(group => <option key={group._id} value={group._id}>{group.name}</option>)}
                    </select>
                </div>
                <div className="flex justify-end gap-2 pt-4">
                    <Button onClick={onClose} className="bg-gray-300 hover:bg-gray-400 text-black">Cancel</Button>
                    <Button type="submit">Save User</Button>
                </div>
            </form>
        </Modal>
    );
}

function GroupManagement() {
    const { data: groups, error, loading, refetch } = useApi('/api/groups');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentGroup, setCurrentGroup] = useState(null);
    const { authHeader, logout } = useAuth();
    
    const handleOpenModal = (group = null) => {
        setCurrentGroup(group);
        setIsModalOpen(true);
    };
    const handleCloseModal = () => {
        setIsModalOpen(false);
        setCurrentGroup(null);
    };

    const handleSave = async (groupData) => {
        const url = currentGroup ? `/api/groups/${currentGroup._id}` : '/api/groups';
        const method = currentGroup ? 'PUT' : 'POST';
        try {
            const response = await fetch(url, { method, headers: { ...authHeader, 'Content-Type': 'application/json' }, body: JSON.stringify(groupData) });
            if(response.status === 401) { logout(); return; }
            if(!response.ok) throw new Error('Failed to save group');
            refetch();
            handleCloseModal();
        } catch(err) { alert(err.message); }
    };

    const handleDelete = async (groupId) => {
        if(window.confirm('Are you sure? This will not remove users from the group, just the group itself.')) {
            try {
                const response = await fetch(`/api/groups/${groupId}`, { method: 'DELETE', headers: authHeader });
                if(response.status === 401) { logout(); return; }
                if(!response.ok) throw new Error('Failed to delete group.');
                refetch();
            } catch(err) { alert(err.message); }
        }
    }
    
    if (loading) return <div>Loading groups...</div>;
    if (error) return <div className="text-red-500">Error: {error}</div>;

    return (
         <div>
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-3xl font-bold">Group Management</h1>
                <Button onClick={() => handleOpenModal()}>Add Group</Button>
            </div>
             <Table headers={['Name', 'Description', 'Actions']}>
                {(groups || []).map(group => (
                    <tr key={group._id} className="bg-white border-b hover:bg-gray-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{group.name}</td>
                        <td className="px-6 py-4">{group.description}</td>
                        <td className="px-6 py-4 flex gap-2">
                            <Button onClick={() => handleOpenModal(group)} className="bg-yellow-500 hover:bg-yellow-600 text-white text-xs">Edit</Button>
                            <Button onClick={() => handleDelete(group._id)} className="bg-red-600 hover:bg-red-700 text-white text-xs">Delete</Button>
                        </td>
                    </tr>
                ))}
            </Table>
            <GroupForm isOpen={isModalOpen} onClose={handleCloseModal} onSave={handleSave} group={currentGroup} />
        </div>
    )
}

function GroupForm({ isOpen, onClose, onSave, group }) {
     const [formData, setFormData] = useState({});
     useEffect(() => { setFormData(group || {}); }, [group, isOpen]);

     const handleChange = (e) => setFormData(prev => ({...prev, [e.target.name]: e.target.value}));

     const handleSubmit = (e) => { e.preventDefault(); onSave(formData); };
    
     return (
         <Modal isOpen={isOpen} onClose={onClose} title={group ? 'Edit Group' : 'Add Group'}>
             <form onSubmit={handleSubmit} className="space-y-4">
                 <div>
                    <label className="block text-sm font-medium">Group Name</label>
                    <input type="text" name="name" value={formData.name || ''} onChange={handleChange} required className="w-full px-3 py-2 mt-1 border rounded-md"/>
                </div>
                <div>
                    <label className="block text-sm font-medium">Description</label>
                    <textarea name="description" value={formData.description || ''} onChange={handleChange} className="w-full px-3 py-2 mt-1 border rounded-md"></textarea>
                </div>
                 <div className="flex justify-end gap-2 pt-4">
                    <Button onClick={onClose} className="bg-gray-300 hover:bg-gray-400 text-black">Cancel</Button>
                    <Button type="submit">Save Group</Button>
                </div>
             </form>
         </Modal>
     );
}

function RuleManagement() {
    const { data: rules, error, loading, refetch } = useApi('/api/rules');
    const { data: users } = useApi('/api/users');
    const { data: groups } = useApi('/api/groups');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentRule, setCurrentRule] = useState(null);
    const { authHeader, logout } = useAuth();
    
    const handleOpenModal = (rule = null) => {
        setCurrentRule(rule);
        setIsModalOpen(true);
    };
    const handleCloseModal = () => {
        setIsModalOpen(false);
        setCurrentRule(null);
    };
    
    const handleSave = async (ruleData) => {
         // Clean up empty schedule fields
        if (ruleData.schedule && !ruleData.schedule.startTime) delete ruleData.schedule.startTime;
        if (ruleData.schedule && !ruleData.schedule.endTime) delete ruleData.schedule.endTime;
        if (ruleData.schedule && (!ruleData.schedule.days || ruleData.schedule.days.length === 0)) delete ruleData.schedule.days;
        if (ruleData.schedule && Object.keys(ruleData.schedule).length === 0) delete ruleData.schedule;

        const url = currentRule ? `/api/rules/${currentRule._id}` : '/api/rules';
        const method = currentRule ? 'PUT' : 'POST';
        try {
            const response = await fetch(url, { method, headers: { ...authHeader, 'Content-Type': 'application/json' }, body: JSON.stringify(ruleData) });
            if(response.status === 401) { logout(); return; }
            if(!response.ok) {
                const errData = await response.json();
                throw new Error(errData.msg || 'Failed to save rule.');
            }
            refetch();
            handleCloseModal();
        } catch(err) { alert(err.message); }
    };

    const handleDelete = async (ruleId) => {
        if(window.confirm('Are you sure you want to delete this rule?')) {
            try {
                const response = await fetch(`/api/rules/${ruleId}`, { method: 'DELETE', headers: authHeader });
                if(response.status === 401) { logout(); return; }
                if(!response.ok) throw new Error('Failed to delete rule.');
                refetch();
            } catch(err) { alert(err.message); }
        }
    }

    if (loading) return <div>Loading rules...</div>;
    if (error) return <div className="text-red-500">Error: {error}</div>;

    return (
         <div>
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-3xl font-bold">Rule Management</h1>
                <Button onClick={() => handleOpenModal()}>Add Rule</Button>
            </div>
             <Table headers={['Type', 'Target', 'Applies To', 'Schedule', 'Status', 'Actions']}>
                {(rules || []).map(rule => (
                    <tr key={rule._id} className="bg-white border-b hover:bg-gray-50">
                        <td className={`px-6 py-4 font-medium ${rule.type === 'allow' ? 'text-green-600' : 'text-red-600'}`}>{rule.type}</td>
                        <td className="px-6 py-4">{rule.targetType}: <span className="font-mono">{rule.target}</span></td>
                        <td className="px-6 py-4 text-xs">
                            {rule.users.length > 0 && <div>Users: {rule.users.map(u => u.username).join(', ')}</div>}
                            {rule.groups.length > 0 && <div>Groups: {rule.groups.map(g => g.name).join(', ')}</div>}
                            {rule.users.length === 0 && rule.groups.length === 0 && <div>Global (All Users)</div>}
                        </td>
                        <td className="px-6 py-4 text-xs">{rule.schedule?.days?.join(', ') || 'Always'} {rule.schedule?.startTime}-{rule.schedule?.endTime}</td>
                        <td className="px-6 py-4">{rule.enabled ? 'Enabled' : 'Disabled'}</td>
                        <td className="px-6 py-4 flex gap-2">
                            <Button onClick={() => handleOpenModal(rule)} className="bg-yellow-500 hover:bg-yellow-600 text-white text-xs">Edit</Button>
                            <Button onClick={() => handleDelete(rule._id)} className="bg-red-600 hover:bg-red-700 text-white text-xs">Delete</Button>
                        </td>
                    </tr>
                ))}
            </Table>
            <RuleForm isOpen={isModalOpen} onClose={handleCloseModal} onSave={handleSave} rule={currentRule} users={users || []} groups={groups || []} />
        </div>
    )
}

function RuleForm({ isOpen, onClose, onSave, rule, users, groups }) {
    const [formData, setFormData] = useState({ enabled: true, schedule: { days: [] } });

    useEffect(() => {
        if (rule) {
            setFormData({
                ...rule,
                users: rule.users.map(u => u._id),
                groups: rule.groups.map(g => g._id),
                schedule: rule.schedule || { days: [] }
            });
        } else {
            setFormData({ type: 'block', targetType: 'domain', users: [], groups: [], schedule: { days: [] }, enabled: true, target: '' });
        }
    }, [rule, isOpen]);
    
    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        
        if (name === 'targetType' && value === 'youtubeShorts') {
             setFormData(prev => ({...prev, targetType: value, target: 'shorts' }));
        } else if (name === 'enabled') {
            setFormData(prev => ({...prev, enabled: checked}));
        } else {
            setFormData(prev => ({...prev, [name]: value}));
        }
    };
    
    const handleMultiSelectChange = (e) => {
        const { name } = e.target;
        const selected = Array.from(e.target.selectedOptions, option => option.value);
        setFormData(prev => ({ ...prev, [name]: selected }));
    };

    const handleScheduleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, schedule: { ...prev.schedule, [name]: value } }));
    };

    const handleDayChange = (e) => {
        const { value, checked } = e.target;
        const currentDays = formData.schedule?.days || [];
        const newDays = checked ? [...currentDays, value] : currentDays.filter(day => day !== value);
        setFormData(prev => ({ ...prev, schedule: { ...prev.schedule, days: newDays } }));
    };

    const handleSubmit = (e) => { e.preventDefault(); onSave(formData); };
    const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    
    const getTargetPlaceholder = () => {
        switch (formData.targetType) {
            case 'youtubeChannelId': return 'Enter Channel ID (e.g., UCX6OQ3DkcsbYNE6H8uQQuVA)';
            case 'youtubeChannelHandle': return 'Enter Channel Handle (e.g., @Vsauce)';
            case 'youtubeShorts': return 'Blocked automatically';
            case 'domain': return 'e.g., youtube.com';
            case 'keyword': return 'e.g., games';
            case 'ip': return 'e.g., 8.8.8.8';
            default: return 'Enter target value';
        }
    };

    return (
         <Modal isOpen={isOpen} onClose={onClose} title={rule ? 'Edit Rule' : 'Add Rule'}>
             <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                   <div>
                        <label className="block text-sm font-medium">Type</label>
                        <select name="type" value={formData.type || 'block'} onChange={handleChange} className="w-full px-3 py-2 mt-1 border rounded-md">
                            <option value="block">Block</option>
                            <option value="allow">Allow</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium">Target Type</label>
                        <select name="targetType" value={formData.targetType || 'domain'} onChange={handleChange} className="w-full px-3 py-2 mt-1 border rounded-md">
                            <option value="domain">Domain</option>
                            <option value="keyword">Keyword</option>
                            <option value="ip">IP Address</option>
                            <option value="youtubeShorts">YouTube Shorts</option>
                            <option value="youtubeChannelId">YouTube Channel ID</option>
                            <option value="youtubeChannelHandle">YouTube Channel Handle</option>
                        </select>
                    </div>
                </div>
                <div>
                    <label className="block text-sm font-medium">Target</label>
                    <input 
                        placeholder={getTargetPlaceholder()}
                        type="text" 
                        name="target" 
                        value={formData.target || ''} 
                        onChange={handleChange} 
                        required 
                        disabled={formData.targetType === 'youtubeShorts'}
                        className="w-full px-3 py-2 mt-1 border rounded-md disabled:bg-gray-100"
                    />
                </div>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium">Apply to Users (optional)</label>
                        <select multiple name="users" value={formData.users || []} onChange={handleMultiSelectChange} className="w-full h-32 px-3 py-2 mt-1 border rounded-md"><option value="">-- All Users --</option>{users.map(u => <option key={u._id} value={u._id}>{u.username}</option>)}</select>
                    </div>
                     <div>
                        <label className="block text-sm font-medium">Apply to Groups (optional)</label>
                        <select multiple name="groups" value={formData.groups || []} onChange={handleMultiSelectChange} className="w-full h-32 px-3 py-2 mt-1 border rounded-md"><option value="">-- All Groups --</option>{groups.map(g => <option key={g._id} value={g._id}>{g.name}</option>)}</select>
                    </div>
                </div>

                <fieldset className="border p-4 rounded-md">
                    <legend className="text-sm font-medium px-2">Schedule (optional)</legend>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs">Start Time</label>
                            <input type="time" name="startTime" value={formData.schedule?.startTime || ''} onChange={handleScheduleChange} className="w-full px-3 py-2 mt-1 border rounded-md"/>
                        </div>
                         <div>
                            <label className="block text-xs">End Time</label>
                            <input type="time" name="endTime" value={formData.schedule?.endTime || ''} onChange={handleScheduleChange} className="w-full px-3 py-2 mt-1 border rounded-md"/>
                        </div>
                    </div>
                    <div className="mt-2">
                        <label className="block text-xs mb-1">Days</label>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {daysOfWeek.map(day => (
                                <label key={day} className="flex items-center space-x-2 text-sm">
                                    <input type="checkbox" value={day} checked={formData.schedule?.days?.includes(day)} onChange={handleDayChange} />
                                    <span>{day.substring(0,3)}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                </fieldset>

                <div className="flex items-center">
                    <input type="checkbox" name="enabled" checked={formData.enabled} onChange={handleChange} className="h-4 w-4 rounded border-gray-300"/>
                    <label className="ml-2 block text-sm font-medium">Enabled</label>
                </div>

                 <div className="flex justify-end gap-2 pt-4">
                    <Button onClick={onClose} className="bg-gray-300 hover:bg-gray-400 text-black">Cancel</Button>
                    <Button type="submit">Save Rule</Button>
                </div>
             </form>
         </Modal>
    );
}

function BrowserManagement() {
    const { data: settings, error, loading, refetch } = useApi('/api/settings');
    const [browsers, setBrowsers] = useState('');
    const { authHeader, logout } = useAuth();

    useEffect(() => {
        if (settings?.allowedBrowsers) {
            setBrowsers(settings.allowedBrowsers.join(', '));
        }
    }, [settings]);

    const handleSave = async () => {
        const browserList = browsers.split(',').map(b => b.trim()).filter(b => b);
        try {
            const response = await fetch('/api/settings', {
                method: 'PUT',
                headers: { ...authHeader, 'Content-Type': 'application/json' },
                body: JSON.stringify({ allowedBrowsers: browserList })
            });
            if (response.status === 401) { logout(); return; }
            if (!response.ok) throw new Error('Failed to save settings.');
            alert('Browser list updated successfully! It may take up to a minute for the proxy to apply the new settings.');
            refetch();
        } catch (err) {
            alert(err.message);
        }
    };

    if (loading) return <div>Loading settings...</div>;
    if (error) return <div className="text-red-500">Error: {error}</div>;

    return (
        <div>
            <h1 className="text-3xl font-bold mb-4">Browser Whitelist</h1>
            <div className="bg-white p-6 rounded-lg shadow">
                <p className="mb-4 text-gray-600">
                    Enter the browser identifiers you want to allow, separated by commas.
                    This is based on the browser's User-Agent string. Common values are:
                    <code className="bg-gray-200 p-1 rounded-md mx-1">Chrome</code>,
                    <code className="bg-gray-200 p-1 rounded-md mx-1">Edg/</code> (for Edge),
                    <code className="bg-gray-200 p-1 rounded-md mx-1">Firefox</code>.
                </p>
                <textarea
                    className="w-full p-2 border rounded-md font-mono"
                    rows="4"
                    value={browsers}
                    onChange={(e) => setBrowsers(e.target.value)}
                />
                <div className="mt-4 flex justify-end">
                    <Button onClick={handleSave}>Save Changes</Button>
                </div>
            </div>
        </div>
    );
}

function LogViewer() {
    const [filters, setFilters] = useState({ page: 1, limit: 20 });
    const { data, error, loading, refetch } = useApi('/api/logs', filters);
    const logs = data?.logs || [];
    const totalPages = data?.totalPages || 1;
    const currentPage = data?.currentPage || 1;
    const { authHeader } = useAuth();
    
    const handleFilterChange = (e) => {
        setFilters(prev => ({...prev, [e.target.name]: e.target.value, page: 1}));
    }
    
    const handlePageChange = (newPage) => {
        if (newPage > 0 && newPage <= totalPages) {
            setFilters(prev => ({ ...prev, page: newPage }));
        }
    }
    
    useEffect(() => {
        refetch(filters);
    }, [filters]);
    
    const exportToCsv = async () => {
        const allLogsResponse = await fetch(`/api/logs?${new URLSearchParams({...filters, limit: 10000, page: 1})}`, { headers: authHeader });
        const allLogsData = await allLogsResponse.json();
        const logsToExport = allLogsData.logs;

        if (logsToExport.length === 0) {
            alert('No logs to export.');
            return;
        }

        let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += "Timestamp,Username,Source IP,Action,URL,Destination,Browser,Reason\n";

        logsToExport.forEach(log => {
            const row = [
                `"${new Date(log.timestamp).toLocaleString()}"`,
                `"${log.username || 'N/A'}"`,
                `"${log.sourceIp}"`,
                `"${log.action}"`,
                `"${log.url}"`,
                `"${log.destination}"`,
                `"${log.browser}"`,
                `"${log.reason || ''}"`
            ].join(",");
            csvContent += row + "\r\n";
        });
        
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", "logs.csv");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    return (
         <div>
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-3xl font-bold">Log Viewer</h1>
                <Button onClick={exportToCsv} className="bg-green-600 hover:bg-green-700 text-white">Export to CSV</Button>
            </div>

            <div className="bg-white p-4 rounded-lg shadow mb-4 flex gap-4 items-center flex-wrap">
                <input type="text" name="user" placeholder="Filter by username..." onChange={handleFilterChange} className="border p-2 rounded-md" />
                <select name="action" onChange={handleFilterChange} className="border p-2 rounded-md">
                    <option value="">All Actions</option>
                    <option value="allowed">Allowed</option>
                    <option value="blocked">Blocked</option>
                </select>
                <input type="date" name="startDate" onChange={handleFilterChange} className="border p-2 rounded-md"/>
                 <input type="date" name="endDate" onChange={handleFilterChange} className="border p-2 rounded-md"/>
            </div>
            
             {loading && <div>Loading logs...</div>}
             {error && <div className="text-red-500">Error: {error}</div>}
            
             <Table headers={['Timestamp', 'Username', 'Source IP', 'Action', 'URL', 'Destination', 'Browser', 'Reason']}>
                {logs.map(log => (
                    <tr key={log._id} className="bg-white border-b hover:bg-gray-50">
                        <td className="px-6 py-4">{new Date(log.timestamp).toLocaleString()}</td>
                        <td className="px-6 py-4">{log.username || 'N/A'}</td>
                        <td className="px-6 py-4">{log.sourceIp}</td>
                        <td className={`px-6 py-4 ${log.action === 'allowed' ? 'text-green-600' : 'text-red-600'}`}>{log.action}</td>
                        <td className="px-6 py-4 max-w-xs truncate" title={log.url}>{log.url}</td>
                        <td className="px-6 py-4">{log.destination}</td>
                        <td className="px-6 py-4 max-w-xs truncate" title={log.browser}>{log.browser}</td>
                        <td className="px-6 py-4">{log.reason}</td>
                    </tr>
                ))}
            </Table>

            <div className="flex justify-between items-center mt-4">
                <Button onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage <= 1}>Previous</Button>
                <span>Page {currentPage} of {totalPages}</span>
                <Button onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage >= totalPages}>Next</Button>
            </div>
        </div>
    )
}

function DataUsage() {
    const [filters, setFilters] = useState({});
    const { data: usageData, error, loading, refetch } = useApi('/api/logs/data-usage', filters);

    const setDateRange = (period) => {
        const endDate = new Date();
        let startDate = new Date();

        if (period === 'today') {
            startDate.setHours(0, 0, 0, 0);
        } else if (period === 'week') {
            startDate.setDate(startDate.getDate() - 7);
        } else if (period === 'month') {
            startDate.setMonth(startDate.getMonth() - 1);
        }

        const newFilters = {
            startDate: startDate.toISOString().split('T')[0],
            endDate: endDate.toISOString().split('T')[0]
        };
        setFilters(newFilters);
        refetch(newFilters);
    };

    useEffect(() => {
        setDateRange('week');
    }, []);

    const handleDateChange = (e) => {
        const newFilters = { ...filters, [e.target.name]: e.target.value };
        setFilters(newFilters);
        refetch(newFilters);
    };

    const formatBytes = (bytes) => {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    return (
        <div>
            <h1 className="text-3xl font-bold mb-4">Data Usage</h1>

            <div className="bg-white p-4 rounded-lg shadow mb-4 flex gap-4 items-center flex-wrap">
                <Button onClick={() => setDateRange('today')}>Today</Button>
                <Button onClick={() => setDateRange('week')}>This Week</Button>
                <Button onClick={() => setDateRange('month')}>This Month</Button>
                <input type="date" name="startDate" value={filters.startDate || ''} onChange={handleDateChange} className="border p-2 rounded-md"/>
                <input type="date" name="endDate" value={filters.endDate || ''} onChange={handleDateChange} className="border p-2 rounded-md"/>
            </div>

            {loading && <div>Loading data usage...</div>}
            {error && <div className="text-red-500">Error: {error}</div>}

            <Table headers={['Username', 'Data Sent', 'Data Received', 'Total Usage']}>
                {(usageData || []).map(user => (
                    <tr key={user.username} className="bg-white border-b hover:bg-gray-50">
                        <td className="px-6 py-4 font-medium text-gray-900">{user.username}</td>
                        <td className="px-6 py-4">{formatBytes(user.totalDataSent)}</td>
                        <td className="px-6 py-4">{formatBytes(user.totalDataReceived)}</td>
                        <td className="px-6 py-4">{formatBytes(user.totalDataSent + user.totalDataReceived)}</td>
                    </tr>
                ))}
            </Table>
        </div>
    );
}

function Dashboard() {
    const [liveLogs, setLiveLogs] = useState([]);
    const { data: users, loading: usersLoading } = useApi('/api/users');
    const { data: rules, loading: rulesLoading } = useApi('/api/rules');
    const { data: groups, loading: groupsLoading } = useApi('/api/groups');
    const { token } = useAuth();

    useEffect(() => {
        const socket = io({ auth: { token } });
        window.socket = socket;
        socket.on('connect', () => console.log('WebSocket Connected'));
        socket.on('newLog', (newLog) => {
            setLiveLogs(prev => [newLog, ...prev].slice(0, 20));
        });
        
        return () => {
            socket.disconnect();
            window.socket = null;
        }
    }, [token]);

    const StatCard = ({ title, value, loading }) => (
        <div className="bg-white p-4 rounded-lg shadow"><h3 className="text-gray-500">{title}</h3><p className="text-2xl font-bold">{loading ? '...' : value}</p></div>
    );

    return (
        <div>
            <h1 className="text-3xl font-bold">Dashboard</h1>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                <StatCard title="Total Users" value={users?.length || 0} loading={usersLoading} />
                <StatCard title="Configured Groups" value={groups?.length || 0} loading={groupsLoading} />
                <StatCard title="Active Rules" value={rules?.length || 0} loading={rulesLoading} />
            </div>
            <div className="mt-6 bg-white p-4 rounded-lg shadow">
                 <h2 className="text-xl font-semibold mb-2">Live Traffic</h2>
                 <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                            <tr>
                                <th className="px-4 py-3">Time</th><th>User</th><th>Action</th><th className="w-1/2">URL</th><th>Browser</th><th>Reason</th>
                            </tr>
                        </thead>
                        <tbody>
                            {liveLogs.length === 0 && <tr><td colSpan="6" className="text-center p-4 text-gray-500">Waiting for traffic...</td></tr>}
                            {liveLogs.map((log, i) => (
                                <tr key={i} className="border-b hover:bg-gray-50">
                                    <td className="px-4 py-2">{new Date(log.timestamp).toLocaleTimeString()}</td>
                                    <td>{log.user?.username || 'N/A'}</td>
                                    <td className={log.action === 'allowed' ? 'text-green-600' : 'text-red-600'}>{log.action}</td>
                                    <td className="truncate" title={log.url}>{log.url}</td>
                                    <td className="truncate" title={log.browser}>{log.browser}</td>
                                    <td className="truncate" title={log.reason}>{log.reason}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

function LoginScreen() {
    const { login } = useAuth();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        try {
            await login(username, password);
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div className="flex items-center justify-center min-h-screen">
            <div className="w-full max-w-md p-8 space-y-6 bg-white rounded-lg shadow-md">
                <h2 className="text-2xl font-bold text-center">Control Panel Login</h2>
                <form onSubmit={handleSubmit} className="space-y-6">
                     <div>
                        <label className="block text-sm font-medium">Username</label>
                        <input type="text" value={username} onChange={e => setUsername(e.target.value)} required className="w-full px-3 py-2 mt-1 border rounded-md"/>
                    </div>
                    <div>
                        <label className="block text-sm font-medium">Password</label>
                        <input type="password" value={password} onChange={e => setPassword(e.target.value)} required className="w-full px-3 py-2 mt-1 border rounded-md"/>
                    </div>
                    {error && <p className="text-sm text-red-600 text-center">{error}</p>}
                    <Button type="submit" className="w-full">Login</Button>
                </form>
            </div>
        </div>
    );
}

function AdminLayout() {
    const [view, setView] = useState('dashboard');
    return (
        <div className="flex h-screen bg-gray-200">
            <Sidebar setView={setView} currentView={view} />
            <main className="flex-1 p-6 overflow-y-auto">
                {view === 'dashboard' && <Dashboard />}
                {view === 'users' && <UserManagement />}
                {view === 'groups' && <GroupManagement />}
                {view === 'rules' && <RuleManagement />}
                {view === 'browsers' && <BrowserManagement />}
                {view === 'logs' && <LogViewer />}
                {view === 'data-usage' && <DataUsage />}
            </main>
        </div>
    );
}

function UserDashboard() {
    const { user, logout } = useAuth();

    return (
        <div className="flex items-center justify-center min-h-screen">
            <div className="w-full max-w-md p-8 space-y-6 bg-white rounded-lg shadow-md text-center">
                <h2 className="text-2xl font-bold">Welcome</h2>
                <p className="text-gray-600">You are connected as:</p>
                <p className="text-xl font-semibold text-blue-600">{user?.username}</p>
                <Button onClick={logout} className="w-full bg-red-600 hover:bg-red-700 text-white mt-4">
                    Logout
                </Button>
            </div>
        </div>
    );
}


function Sidebar({ setView, currentView }) {
     const { logout, user } = useAuth();
     const NavItem = ({ viewName, label, children }) => (
        <a href="#" onClick={(e) => {e.preventDefault(); setView(viewName)}} className={`flex items-center px-4 py-2 text-gray-300 rounded-md hover:bg-gray-700 ${currentView === viewName ? 'bg-gray-900 text-white' : ''}`}>
            {children} <span className="mx-4 font-medium">{label}</span>
        </a>
    );

    return (
        <div className="flex flex-col w-64 bg-gray-800">
            <div className="flex items-center justify-center h-16 text-white"><span className="text-xl font-bold">Admin Panel</span></div>
            <div className="flex flex-col flex-1 p-2">
                <nav className="flex-1 space-y-2">
                   <NavItem viewName="dashboard" label="Dashboard"><IconDashboard /></NavItem>
                   <NavItem viewName="users" label="Users"><IconUsers /></NavItem>
                   <NavItem viewName="groups" label="Groups"><IconGroups /></NavItem>
                   <NavItem viewName="rules" label="Rules"><IconRules /></NavItem>
                   <NavItem viewName="browsers" label="Browsers"><IconBrowser /></NavItem>
                   <NavItem viewName="logs" label="Logs"><IconLogs /></NavItem>
                   <NavItem viewName="data-usage" label="Data Usage"><IconDataUsage /></NavItem>
                </nav>
                 <div className="p-2">
                     <div className="text-gray-400 text-sm p-2">Logged in as <strong>{user?.username || '...'}</strong></div>
                     <a href="#" onClick={logout} className="flex items-center px-4 py-2 text-gray-300 rounded-md bg-gray-700 hover:bg-red-600 hover:text-white">
                        <IconLogout/> <span className="mx-4 font-medium">Logout</span>
                    </a>
                 </div>
            </div>
        </div>
    );
}

function App() {
    const { isAuthenticated, user, loading } = useAuth();
    if (loading) {
        return <div className="flex items-center justify-center h-screen text-xl">Loading...</div>;
    }
    if (!isAuthenticated) {
        return <LoginScreen />;
    }
    return user?.role === 'admin' ? <AdminLayout /> : <UserDashboard />;
}

// --- SVG Icons ---
const IconDashboard = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/></svg>;
const IconUsers = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M15 21a6 6 0 00-9-5.197m0 0A5.975 5.975 0 006 15a5.975 5.975 0 00-3-1.197M15 21a9 9 0 00-9-9m9 9a9 9 0 01-9-9"/></svg>;
const IconGroups = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"/></svg>;
const IconRules = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>;
const IconBrowser = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3.51 9h16.98M3.51 15h16.98M12 3a18.2 18.2 0 00-8.62 3.12A18.2 18.2 0 0012 21a18.2 18.2 0 008.62-3.12A18.2 18.2 0 0012 3z"></path></svg>;
const IconLogs = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V7a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>;
const IconLogout = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>;
const IconDataUsage = () => <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path></svg>;

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<AuthProvider><App /></AuthProvider>);