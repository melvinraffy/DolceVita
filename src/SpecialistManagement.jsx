import React, { useEffect, useState } from 'react';
import { apiCreateSpecialist, apiSaveSpecialistPhoto, apiSaveSpecialistServices, apiSetSpecialistActive, apiSpecialistPhotoUrl } from './api.js';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export default function SpecialistManagement({ data, refresh, toast }) {
  const [selected, setSelected] = useState('');
  const [services, setServices] = useState([]);
  const [newServices, setNewServices] = useState([]);
  const [name, setName] = useState('');
  const [newPhoto, setNewPhoto] = useState(null);
  const [editPhoto, setEditPhoto] = useState(null);
  const [category, setCategory] = useState('all');
  const [newCategory, setNewCategory] = useState('all');
  const [saving, setSaving] = useState(false);
  const available = data.services.filter(service => service.is_active && service.is_available);
  const categories = data.categories.filter(item => available.some(service => String(service.category_id) === String(item.id)));
  const visible = available.filter(service => category === 'all' || String(service.category_id) === category);
  const visibleIds = visible.map(service => service.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => services.includes(id));
  const specialists = data.specialists || [];
  const person = specialists.find(item => item.id === selected);

  useEffect(() => {
    setServices((data.specialist_service_assignments || []).filter(item => item.specialist_id === selected).map(item => Number(item.service_id)));
    setEditPhoto(null);
  }, [selected, data.specialist_service_assignments]);

  const validatePhoto = file => {
    if (!file) return false;
    if (!PHOTO_TYPES.includes(file.type) || file.size > 2 * 1024 * 1024) {
      toast({ type: 'danger', message: 'Choose a JPEG, PNG, or WebP photo no larger than 2 MB.' });
      return false;
    }
    return true;
  };
  const create = async event => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await apiCreateSpecialist(name.trim());
      let photoWarning = '';
      if (newPhoto) {
        try { await apiSaveSpecialistPhoto(result.id, newPhoto); }
        catch (error) { photoWarning = ` Specialist created, but the photo was not saved: ${error.message}`; }
      }
      if (newServices.length) {
        try { await apiSaveSpecialistServices(result.id, newServices); }
        catch (error) { photoWarning += ` Specialist created, but service assignments were not saved: ${error.message}`; }
      }
      await refresh();
      setSelected(result.id);
      setName('');
      setNewPhoto(null);
      setNewServices([]);
      toast({ type: photoWarning ? 'warning' : 'success', message: result.message + photoWarning });
    } catch (error) { toast({ type: 'danger', message: error.message }); }
    finally { setSaving(false); }
  };
  const savePhoto = async () => {
    if (!editPhoto || !selected) return;
    setSaving(true);
    try {
      const result = await apiSaveSpecialistPhoto(selected, editPhoto);
      await refresh();
      setEditPhoto(null);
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
  const setActive = async () => {
    if (!person) return;
    setSaving(true);
    try {
      const result = await apiSetSpecialistActive(person.id, !person.is_active);
      await refresh();
      toast({ type: 'success', message: result.message });
    } catch (error) { toast({ type: 'danger', message: error.message }); }
    finally { setSaving(false); }
  };
  const toggleAll = () => setServices(current => allVisibleSelected ? current.filter(id => !visibleIds.includes(id)) : [...new Set([...current, ...visibleIds])]);

  return <section className="section-padding"><div className="container">
    <div className="service-management-heading"><div><p className="eyebrow"><span></span> Administrator / Owner Area</p><h1 className="section-title">Staff Specialist management</h1><p className="section-copy">Add Staff Specialists and assign their specific services and expertise. Staff Personnel / Receptionist accounts are separate and are not shown here.</p></div></div>
    <form onSubmit={create} className="staff-service-management mb-4"><h2 className="fs-4">Add a Staff Specialist</h2><label className="form-label" htmlFor="specialist-name">Specialist name</label><input id="specialist-name" className="form-control" style={{ maxWidth: 360 }} value={name} onChange={event => setName(event.target.value)} required maxLength={120} placeholder="Name shown to customers"/><label className="form-label mt-3" htmlFor="specialist-new-photo">Profile photo (optional)</label><input id="specialist-new-photo" type="file" className="form-control" style={{ maxWidth: 360 }} accept="image/jpeg,image/png,image/webp" onChange={event => setNewPhoto(validatePhoto(event.target.files?.[0]) ? event.target.files[0] : null)}/><small className="text-muted d-block mb-3">JPEG, PNG or WebP, up to 2 MB. No login account is created.</small><p className="fw-semibold">Services offered</p><div className="d-flex gap-2 flex-wrap align-items-center mb-3"><label htmlFor="new-specialist-category" className="form-label mb-0">Service category</label><select id="new-specialist-category" className="form-select specialist-category-select" value={newCategory} onChange={event => setNewCategory(event.target.value)}><option value="all">All categories</option>{categories.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button className="btn btn-outline-dv" type="button" disabled={saving || !available.length} onClick={() => setNewServices(current => [...new Set([...current, ...available.filter(service => newCategory === 'all' || String(service.category_id) === newCategory).map(service => service.id)])])}>Select all {newCategory === 'all' ? 'services' : 'in category'}</button><span className="text-muted">{newServices.length} selected</span></div><div className="staff-service-grid">{available.filter(service => newCategory === 'all' || String(service.category_id) === newCategory).map(service => <label className="staff-service-option" key={service.id}><input type="checkbox" checked={newServices.includes(service.id)} onChange={() => setNewServices(current => current.includes(service.id) ? current.filter(id => id !== service.id) : [...current, service.id])}/><span><strong>{service.name}</strong><small>{service.duration_minutes} min</small></span></label>)}</div><button className="btn btn-dv" disabled={saving || !name.trim()}>{saving ? 'Adding...' : 'Add specialist'}</button></form>
    <div className="row g-4"><div className="col-lg-4"><div className="staff-directory-card"><h2 className="fs-4">Staff Specialists</h2>{specialists.map(item => <button className={selected === item.id ? 'is-selected' : ''} type="button" key={item.id} onClick={() => setSelected(item.id)}>{item.photo_path && <img className="specialist-avatar" src={apiSpecialistPhotoUrl(item.photo_path)} alt=""/>}{item.name}{item.is_active ? '' : ' (inactive)'}</button>)}{!specialists.length && <p>No specialists yet. Add one above.</p>}</div></div><div className="col-lg-8"><div className="staff-service-management"><h2 className="fs-4">{person?.name || 'Choose a specialist'}</h2>{person && <><div className="specialist-photo-row">{person.photo_path && <img className="specialist-profile-photo" src={apiSpecialistPhotoUrl(person.photo_path)} alt={`${person.name} profile`}/>}<div><label className="form-label" htmlFor="specialist-edit-photo">{person.photo_path ? 'Replace profile photo' : 'Upload profile photo (optional)'}</label><input id="specialist-edit-photo" key={person.id} type="file" className="form-control" accept="image/jpeg,image/png,image/webp" onChange={event => setEditPhoto(validatePhoto(event.target.files?.[0]) ? event.target.files[0] : null)}/><button type="button" className="btn btn-outline-dv mt-2" disabled={saving || !editPhoto} onClick={savePhoto}>Save photo</button></div></div><p>Assign the services this specialist can perform. Customers can only book specialists assigned to every selected service.</p><div className="d-flex gap-2 flex-wrap align-items-center mb-3"><label htmlFor="specialist-category" className="form-label mb-0">Service category</label><select id="specialist-category" className="form-select specialist-category-select" value={category} onChange={event => setCategory(event.target.value)}><option value="all">All categories</option>{categories.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button type="button" className="btn btn-outline-dv" disabled={saving || !visible.length} onClick={toggleAll}>{allVisibleSelected ? 'Clear shown' : category === 'all' ? 'Select all services' : 'Select all in category'}</button><span className="text-muted">{services.length} selected</span></div><form onSubmit={save}><div className="staff-service-grid">{visible.map(service => <label className="staff-service-option" key={service.id}><input type="checkbox" checked={services.includes(service.id)} onChange={() => setServices(current => current.includes(service.id) ? current.filter(id => id !== service.id) : [...current, service.id])}/><span><strong>{service.name}</strong><small>{service.duration_minutes} min</small></span></label>)}</div><div className="d-flex gap-2 flex-wrap"><button className="btn btn-dv" disabled={saving}>{saving ? 'Saving...' : 'Save service assignments'}</button><button type="button" className="btn btn-outline-dv" disabled={saving} onClick={setActive}>{person.is_active ? 'Deactivate specialist' : 'Activate specialist'}</button></div></form></>}</div></div></div>
  </div></section>;
}