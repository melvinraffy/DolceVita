import React, { useEffect, useRef, useState } from 'react';
import { apiCreateSpecialist, apiSaveSpecialistPhoto, apiSaveSpecialistServices, apiSetSpecialistActive, apiSpecialistPhotoUrl } from './api.js';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export default function SpecialistManagement({ data, refresh, toast }) {
  const [selected, setSelected] = useState('');
  const [adding, setAdding] = useState(false);
  const [services, setServices] = useState([]);
  const [newServices, setNewServices] = useState([]);
  const [name, setName] = useState('');
  const [createdId, setCreatedId] = useState('');
  const [newPhoto, setNewPhoto] = useState(null);
  const [photoError, setPhotoError] = useState('');
  const editPhotoInput = useRef(null);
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
  }, [selected, data.specialist_service_assignments]);

  useEffect(() => {
    setPhotoError('');
    if (editPhotoInput.current) editPhotoInput.current.value = '';
  }, [selected]);

  useEffect(() => {
    if (!adding && !person) return;
    const onKeyDown = event => {
      if (event.key === 'Escape' && !saving) { if (adding) closeAdd(); else setSelected(''); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [adding, person, saving]);

  const validatePhoto = file => {
    if (!file) return false;
    if (!PHOTO_TYPES.includes(file.type) || file.size > 50 * 1024 * 1024) {
      const message = 'Choose a JPEG, PNG, or WebP photo no larger than 50 MB.';
      setPhotoError(message);
      toast({ type: 'danger', message });
      return false;
    }
    setPhotoError('');
    return true;
  };
  const closeAdd = () => {
    if (saving) return;
    if (createdId) refresh();
    setAdding(false);
    setName('');
    setCreatedId('');
    setNewPhoto(null);
    setNewServices([]);
    setNewCategory('all');
  };
  const create = async event => {
    event.preventDefault();
    if (!newServices.length) {
      toast({ type: 'danger', message: 'Choose at least one service offered by this specialist.' });
      return;
    }
    setSaving(true);
    try {
      const result = createdId ? { id: createdId, message: 'Specialist added.' } : await apiCreateSpecialist(name.trim());
      if (!createdId) setCreatedId(result.id);
      await apiSaveSpecialistServices(result.id, newServices);
      let warning = '';
      if (newPhoto) {
        try { await apiSaveSpecialistPhoto(result.id, newPhoto); }
        catch (error) { warning += ` Specialist created, but the photo was not saved: ${error.message}`; }
      }
      await refresh();
      setAdding(false);
      setName('');
      setCreatedId('');
      setNewPhoto(null);
      setNewServices([]);
      setNewCategory('all');
      toast({ type: warning ? 'warning' : 'success', message: result.message + warning });
    } catch (error) { toast({ type: 'danger', message: `${error.message} ${createdId ? 'Retry saving services in this form.' : 'Please try again.'}` }); }
    finally { setSaving(false); }
  };
  const savePhoto = async () => {
    if (!selected) return;
    const file = editPhotoInput.current?.files?.[0];
    if (!file) {
      setPhotoError('Choose a profile photo before saving.');
      return;
    }
    if (!validatePhoto(file)) return;
    setSaving(true);
    try {
      const result = await apiSaveSpecialistPhoto(selected, file);
      await refresh();
      if (editPhotoInput.current) editPhotoInput.current.value = '';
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
    <div className="service-management-heading specialist-page-heading"><div><p className="eyebrow"><span></span> Administrator / Owner Area</p><h1 className="section-title">Staff Specialists</h1><p className="section-copy">View specialist expertise and manage services. Staff Personnel / Receptionist accounts remain separate.</p></div><button type="button" className="btn btn-dv" onClick={() => setAdding(true)}><i className="bi bi-plus-lg me-1"/> Add Staff Specialist</button></div>
    <div className="staff-directory-card specialist-directory"><h2 className="fs-4">Existing specialists</h2>{specialists.length ? <div className="specialist-directory-list">{specialists.map(item => {
      const assigned = (data.specialist_service_assignments || []).filter(assignment => assignment.specialist_id === item.id).length;
      return <div className="specialist-directory-item" key={item.id}><div className="specialist-directory-person">{item.photo_path ? <img className="specialist-avatar" src={apiSpecialistPhotoUrl(item.photo_path)} alt=""/> : <span className="specialist-directory-avatar" aria-hidden="true"><i className="bi bi-person-fill"/></span>}<div><strong>{item.name}</strong><small>{item.is_active ? 'Active' : 'Inactive'} · {assigned} service{assigned === 1 ? '' : 's'} offered</small></div></div><button type="button" className="btn btn-outline-dv btn-sm" onClick={() => setSelected(item.id)}>View info</button></div>;
    })}</div> : <p className="text-muted mb-0">No specialists yet. Use Add Staff Specialist to create one.</p>}</div>

    {adding && <div className="dv-react-modal" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeAdd(); }}><div className="dv-react-modal-card specialist-modal-card" role="dialog" aria-modal="true" aria-labelledby="specialist-add-title"><div className="dv-react-modal-head"><h2 id="specialist-add-title" className="fs-4 mb-0">Add Staff Specialist</h2><button type="button" className="btn-close" aria-label="Close add specialist" disabled={saving} onClick={closeAdd}/></div><form onSubmit={create} className="dv-react-modal-body"><label className="form-label" htmlFor="specialist-name">Specialist name</label><input id="specialist-name" className="form-control" value={name} onChange={event => setName(event.target.value)} required maxLength={120} placeholder="Name shown to customers" autoFocus/><label className="form-label mt-3" htmlFor="specialist-new-photo">Profile photo (optional)</label><input id="specialist-new-photo" type="file" className="form-control" accept="image/jpeg,image/png,image/webp" onChange={event => setNewPhoto(validatePhoto(event.target.files?.[0]) ? event.target.files[0] : null)}/><small className="text-muted d-block mb-3">JPEG, PNG or WebP, up to 50 MB. No login account is created.</small><p className="fw-semibold mb-2">Services offered</p><div className="d-flex gap-2 flex-wrap align-items-center mb-3"><label htmlFor="new-specialist-category" className="form-label mb-0">Service category</label><select id="new-specialist-category" className="form-select specialist-category-select" value={newCategory} onChange={event => setNewCategory(event.target.value)}><option value="all">All categories</option>{categories.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button className="btn btn-outline-dv" type="button" disabled={saving || !available.length} onClick={() => setNewServices(current => [...new Set([...current, ...available.filter(service => newCategory === 'all' || String(service.category_id) === newCategory).map(service => service.id)])])}>Select all {newCategory === 'all' ? 'services' : 'in category'}</button><span className="text-muted">{newServices.length} selected</span></div><div className="staff-service-grid">{available.filter(service => newCategory === 'all' || String(service.category_id) === newCategory).map(service => <label className="staff-service-option" key={service.id}><input type="checkbox" checked={newServices.includes(service.id)} onChange={() => setNewServices(current => current.includes(service.id) ? current.filter(id => id !== service.id) : [...current, service.id])}/><span><strong>{service.name}</strong><small>{service.duration_minutes} min</small></span></label>)}</div><div className="specialist-modal-actions"><button type="button" className="btn btn-outline-dv" disabled={saving} onClick={closeAdd}>Cancel</button><button className="btn btn-dv" disabled={saving || !name.trim() || !newServices.length}>{saving ? 'Adding...' : 'Add Staff Specialist'}</button></div></form></div></div>}

    {person && <div className="dv-react-modal" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setSelected(''); }}><div className="dv-react-modal-card specialist-modal-card" role="dialog" aria-modal="true" aria-labelledby="specialist-info-title"><div className="dv-react-modal-head"><h2 id="specialist-info-title" className="fs-4 mb-0">{person.name}</h2><button type="button" className="btn-close" aria-label="Close specialist info" disabled={saving} onClick={() => setSelected('')}/></div><div className="dv-react-modal-body"><p className="mb-2"><strong>Status:</strong> {person.is_active ? 'Active' : 'Inactive'}</p><p className="fw-semibold mb-1">Expertise / services offered</p><p className="text-muted">{(data.specialist_service_assignments || []).filter(item => item.specialist_id === person.id).map(item => data.services.find(service => Number(service.id) === Number(item.service_id))?.name).filter(Boolean).join(', ') || 'No services assigned yet.'}</p><div className="specialist-photo-row">{person.photo_path && <img className="specialist-profile-photo" src={apiSpecialistPhotoUrl(person.photo_path)} alt={`${person.name} profile`}/>}<div><label className="form-label" htmlFor="specialist-edit-photo">{person.photo_path ? 'Replace profile photo' : 'Upload profile photo (optional)'}</label><input id="specialist-edit-photo" key={person.id} type="file" className="form-control" accept="image/jpeg,image/png,image/webp" ref={editPhotoInput} onChange={event => { const file = event.target.files?.[0]; const valid = validatePhoto(file); if (file && !valid) event.target.value = ""; }}/>{photoError && <p className="text-danger small mt-2 mb-0" role="alert">{photoError}</p>}<button type="button" className="btn btn-outline-dv mt-2" disabled={saving} onClick={savePhoto}>Save photo</button></div></div><p>Assign the services this specialist can perform. Customers can only book specialists assigned to every selected service.</p><div className="d-flex gap-2 flex-wrap align-items-center mb-3"><label htmlFor="specialist-category" className="form-label mb-0">Service category</label><select id="specialist-category" className="form-select specialist-category-select" value={category} onChange={event => setCategory(event.target.value)}><option value="all">All categories</option>{categories.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button type="button" className="btn btn-outline-dv" disabled={saving || !visible.length} onClick={toggleAll}>{allVisibleSelected ? 'Clear shown' : category === 'all' ? 'Select all services' : 'Select all in category'}</button><span className="text-muted">{services.length} selected</span></div><form onSubmit={save}><div className="staff-service-grid">{visible.map(service => <label className="staff-service-option" key={service.id}><input type="checkbox" checked={services.includes(service.id)} onChange={() => setServices(current => current.includes(service.id) ? current.filter(id => id !== service.id) : [...current, service.id])}/><span><strong>{service.name}</strong><small>{service.duration_minutes} min</small></span></label>)}</div><div className="specialist-modal-actions"><button className="btn btn-dv" disabled={saving}>{saving ? 'Saving...' : 'Save service assignments'}</button><button type="button" className="btn btn-outline-dv" disabled={saving} onClick={setActive}>{person.is_active ? 'Deactivate specialist' : 'Activate specialist'}</button></div></form></div></div></div>}
  </div></section>;
}