import React, { useEffect, useState } from 'react';
import { apiCreateSpecialist, apiCreateStaff, apiSaveSpecialistServices, apiSetSpecialistActive } from './api.js';

export default function SpecialistManagement({ data, refresh, toast }) {
  const [selected, setSelected] = useState('');
  const [services, setServices] = useState([]);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [staffForm, setStaffForm] = useState({ first_name: '', last_name: '', email: '', password: '' });
  const [addingStaff, setAddingStaff] = useState(false);
  const available = data.services.filter(service => service.is_active && service.is_available);
  const specialists = data.specialists || [];

  useEffect(() => {
    setServices((data.specialist_service_assignments || []).filter(item => item.specialist_id === selected).map(item => Number(item.service_id)));
  }, [selected, data.specialist_service_assignments]);

  const create = async event => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await apiCreateSpecialist(name.trim());
      await refresh();
      setSelected(result.id);
      setName('');
      toast({ type: 'success', message: result.message });
    } catch (error) { toast({ type: 'danger', message: error.message }); }
    finally { setSaving(false); }
  };
  const save = async event => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await apiSaveSpecialistServices(selected, services);
      await refresh();
      toast({ type: 'success', message: result.message });
    } catch (error) { toast({ type: 'danger', message: error.message }); }
    finally { setSaving(false); }
  };
  const setActive = async person => {
    setSaving(true);
    try {
      const result = await apiSetSpecialistActive(person.id, !person.is_active);
      await refresh();
      toast({ type: 'success', message: result.message });
    } catch (error) { toast({ type: 'danger', message: error.message }); }
    finally { setSaving(false); }
  };
  const createStaff = async event => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await apiCreateStaff(staffForm);
      await refresh();
      setAddingStaff(false);
      setStaffForm({ first_name: '', last_name: '', email: '', password: '' });
      toast({ type: 'success', message: result.message });
    } catch (error) { toast({ type: 'danger', message: error.message }); }
    finally { setSaving(false); }
  };

  return <section className="section-padding"><div className="container">
    <div className="service-management-heading"><div><p className="eyebrow"><span></span> Administrator / Owner Area</p><h1 className="section-title">Specialists & receptionists</h1><p className="section-copy">Add salon specialists without accounts and assign the services they perform. Receptionists have separate login accounts to process bookings and payments.</p></div></div>
    <form onSubmit={create} className="staff-service-management mb-4"><h2 className="fs-4">Add a service specialist</h2><label className="form-label" htmlFor="specialist-name">Specialist name</label><div className="d-flex gap-2 flex-wrap"><input id="specialist-name" className="form-control" style={{ maxWidth: 360 }} value={name} onChange={event => setName(event.target.value)} required maxLength={120} placeholder="Name shown to customers"/><button className="btn btn-dv" disabled={saving || !name.trim()}>Add specialist</button></div><p className="text-muted mt-2 mb-0">No email, password, or user account is needed.</p></form>
    <div className="row g-4"><div className="col-lg-4"><div className="staff-directory-card"><h2 className="fs-4">Service specialists</h2>{specialists.map(person => <button className={selected === person.id ? 'is-selected' : ''} type="button" key={person.id} onClick={() => setSelected(person.id)}>{person.name}{person.is_active ? '' : ' (inactive)'}</button>)}{!specialists.length && <p>No specialists yet. Add one above.</p>}</div></div><div className="col-lg-8"><form className="staff-service-management" onSubmit={save}><h2 className="fs-4">{selected ? specialists.find(person => person.id === selected)?.name : 'Choose a specialist'}</h2>{selected && <><p>Assign the services this specialist can perform. Customers can only book specialists assigned to every selected service.</p><div className="staff-service-grid">{available.map(service => <label className="staff-service-option" key={service.id}><input type="checkbox" checked={services.includes(service.id)} onChange={() => setServices(current => current.includes(service.id) ? current.filter(id => id !== service.id) : [...current, service.id])}/><span><strong>{service.name}</strong><small>{service.duration_minutes} min</small></span></label>)}</div><div className="d-flex gap-2 flex-wrap"><button className="btn btn-dv" disabled={saving}>{saving ? 'Saving...' : 'Save service assignments'}</button><button type="button" className="btn btn-outline-dv" disabled={saving} onClick={() => setActive(specialists.find(person => person.id === selected))}>{specialists.find(person => person.id === selected)?.is_active ? 'Deactivate specialist' : 'Activate specialist'}</button></div></>}</form></div></div>
    <div className="staff-service-management mt-4"><h2 className="fs-4">Receptionist accounts</h2><p>These accounts process bookings and payments; they are not selectable as salon specialists.</p><p>{data.users.filter(user => user.role === 'staff' && user.status === 'active').map(user => user.name).join(', ') || 'No active receptionist accounts.'}</p><button className="btn btn-outline-dv" type="button" onClick={() => setAddingStaff(true)}>Add receptionist account</button></div>
    {addingStaff && <div className="dv-react-modal"><div className="dv-react-modal-card"><div className="dv-react-modal-head"><h2 className="fs-4 mb-0">Add receptionist account</h2><button type="button" className="btn-close" onClick={() => setAddingStaff(false)} /></div><form className="dv-react-modal-body staff-member-form" onSubmit={createStaff}><div className="row g-3">{['first_name', 'last_name', 'email', 'password'].map(field => <div className="col-md-6" key={field}><input className="form-control" type={field === 'password' ? 'password' : field === 'email' ? 'email' : 'text'} placeholder={{ first_name: 'First name', last_name: 'Last name', email: 'Email address', password: 'Temporary password' }[field]} minLength={field === 'password' ? 8 : undefined} required value={staffForm[field]} onChange={event => setStaffForm(current => ({ ...current, [field]: event.target.value }))}/></div>)}</div><div className="response-template-form-actions"><button type="button" className="btn btn-outline-dv" onClick={() => setAddingStaff(false)}>Cancel</button><button className="btn btn-dv" disabled={saving}>{saving ? 'Adding...' : 'Add receptionist account'}</button></div></form></div></div>}
  </div></section>;
}