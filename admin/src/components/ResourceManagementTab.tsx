import { useState, FormEvent } from 'react';
import {
  Building2,
  Shield,
  Flame,
  LifeBuoy,
  Home,
  Plus,
  Trash2,
} from 'lucide-react';

interface ResourceManagementTabProps {
  hospitals: any[];
  policeStations: any[];
  policeUnits: any[];
  fireStations: any[];
  fireTrucks: any[];
  disasterTeams: any[];
  shelters: any[];
  onCreateHospital: (data: any) => void;
  onDeleteHospital: (id: string) => void;
  onCreatePoliceStation: (data: any) => void;
  onCreatePoliceUnit?: (data: any) => void;
  onCreateFireStation: (data: any) => void;
  onCreateFireTruck?: (data: any) => void;
}

export function ResourceManagementTab({
  hospitals,
  policeStations,
  policeUnits,
  fireStations,
  fireTrucks,
  disasterTeams,
  shelters,
  onCreateHospital,
  onDeleteHospital,
  onCreatePoliceStation,
  onCreateFireStation,
}: ResourceManagementTabProps) {
  const [subTab, setSubTab] = useState<'hospitals' | 'police' | 'fire' | 'disaster' | 'shelters'>('hospitals');
  const [showAddModal, setShowAddModal] = useState(false);

  // Form states for creating resources
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formLat, setFormLat] = useState('18.5204');
  const [formLng, setFormLng] = useState('73.8567');
  const [formPhone, setFormPhone] = useState('+91-20-8000100');
  const [formTotalBeds, setFormTotalBeds] = useState('100');
  const [formAvailableBeds, setFormAvailableBeds] = useState('50');

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (subTab === 'hospitals') {
      onCreateHospital({
        name: formName,
        code: formCode,
        address: formAddress,
        location: { latitude: parseFloat(formLat), longitude: parseFloat(formLng) },
        contactPhone: formPhone,
        totalBeds: parseInt(formTotalBeds),
        availableBeds: parseInt(formAvailableBeds),
        icuTotalBeds: 20,
        icuAvailableBeds: 10,
        emergencyTotalBeds: 30,
        emergencyAvailableBeds: 15,
        traumaLevel: 1,
      });
    } else if (subTab === 'police') {
      onCreatePoliceStation({
        name: formName,
        code: formCode,
        address: formAddress,
        location: { latitude: parseFloat(formLat), longitude: parseFloat(formLng) },
        contactPhone: formPhone,
      });
    } else if (subTab === 'fire') {
      onCreateFireStation({
        name: formName,
        code: formCode,
        address: formAddress,
        location: { latitude: parseFloat(formLat), longitude: parseFloat(formLng) },
        contactPhone: formPhone,
      });
    }
    setShowAddModal(false);
    setFormName('');
    setFormCode('');
    setFormAddress('');
  };

  return (
    <div className="space-y-6">
      {/* Subtab Header */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center space-x-2 overflow-x-auto w-full md:w-auto">
          <button
            onClick={() => setSubTab('hospitals')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              subTab === 'hospitals'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Hospitals ({hospitals.length})</span>
          </button>

          <button
            onClick={() => setSubTab('police')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              subTab === 'police'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Police ({policeStations.length} Stations, {policeUnits.length} Units)</span>
          </button>

          <button
            onClick={() => setSubTab('fire')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              subTab === 'fire'
                ? 'bg-amber-600 text-white shadow-md shadow-amber-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span>Fire &amp; Rescue ({fireStations.length} Stations, {fireTrucks.length} Trucks)</span>
          </button>

          <button
            onClick={() => setSubTab('disaster')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              subTab === 'disaster'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <LifeBuoy className="w-4 h-4" />
            <span>Disaster Teams ({disasterTeams.length})</span>
          </button>

          <button
            onClick={() => setSubTab('shelters')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              subTab === 'shelters'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Home className="w-4 h-4" />
            <span>Shelters ({shelters.length})</span>
          </button>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add New {subTab.toUpperCase().slice(0, -1)}</span>
        </button>
      </div>

      {/* Content Section */}
      {subTab === 'hospitals' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Hospital Name</th>
                <th className="py-3 px-4">Trauma Level</th>
                <th className="py-3 px-4">Available Beds</th>
                <th className="py-3 px-4">ICU Free</th>
                <th className="py-3 px-4">Ambulances</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {hospitals.map((h) => (
                <tr key={h.id} className="hover:bg-slate-800/40">
                  <td className="py-3.5 px-4">
                    <p className="font-bold text-white">{h.name}</p>
                    <p className="text-[11px] text-slate-400">{h.address}</p>
                  </td>
                  <td className="py-3.5 px-4 font-semibold text-emerald-400">
                    Level {h.traumaLevel} Center
                  </td>
                  <td className="py-3.5 px-4 font-mono font-bold text-white">
                    {h.availableBeds} / {h.totalBeds}
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-purple-400">
                    {h.icuAvailableBeds}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-300">
                    {h.availableAmbulances} / {h.totalAmbulances}
                  </td>
                  <td className="py-3.5 px-4 text-slate-400">{h.contactPhone}</td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      onClick={() => onDeleteHospital(h.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      title="Deactivate Hospital"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'police' && (
        <div className="space-y-6">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 font-bold text-xs uppercase text-slate-300">
              Police Precinct Stations
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Station</th>
                  <th className="py-3 px-4">Division</th>
                  <th className="py-3 px-4">Total Units</th>
                  <th className="py-3 px-4">Available</th>
                  <th className="py-3 px-4">Emergency Phone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {policeStations.map((ps) => (
                  <tr key={ps.id} className="hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-bold text-white">{ps.name}</td>
                    <td className="py-3.5 px-4 text-blue-400 font-semibold">{ps.division}</td>
                    <td className="py-3.5 px-4 font-mono">{ps.totalUnits}</td>
                    <td className="py-3.5 px-4 font-mono text-emerald-400 font-bold">{ps.availableUnits}</td>
                    <td className="py-3.5 px-4 text-slate-400">{ps.contactPhone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 font-bold text-xs uppercase text-slate-300">
              Police Fleet &amp; Patrol Units
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Call Sign</th>
                  <th className="py-3 px-4">Unit Type</th>
                  <th className="py-3 px-4">Vehicle #</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Assigned Incident</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {policeUnits.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-mono font-bold text-blue-400">{u.callSign}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-200">{u.type}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-400">{u.vehicleNumber}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.status === 'AVAILABLE'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-400">{u.assignedIncidentId || 'None (In Reserve)'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'fire' && (
        <div className="space-y-6">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 font-bold text-xs uppercase text-slate-300">
              Fire &amp; Rescue Stations
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Station</th>
                  <th className="py-3 px-4">Zone</th>
                  <th className="py-3 px-4">Total Trucks</th>
                  <th className="py-3 px-4">Available</th>
                  <th className="py-3 px-4">Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {fireStations.map((fs) => (
                  <tr key={fs.id} className="hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-bold text-white">{fs.name}</td>
                    <td className="py-3.5 px-4 text-amber-400 font-semibold">{fs.zone}</td>
                    <td className="py-3.5 px-4 font-mono">{fs.totalTrucks}</td>
                    <td className="py-3.5 px-4 font-mono text-emerald-400 font-bold">{fs.availableTrucks}</td>
                    <td className="py-3.5 px-4 text-slate-400">{fs.contactPhone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 font-bold text-xs uppercase text-slate-300">
              Fire Apparatus Fleet
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Call Sign</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Water Capacity</th>
                  <th className="py-3 px-4">Foam Capacity</th>
                  <th className="py-3 px-4">Ladder</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {fireTrucks.map((ft) => (
                  <tr key={ft.id} className="hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-mono font-bold text-amber-400">{ft.callSign}</td>
                    <td className="py-3.5 px-4 font-medium text-slate-200">{ft.type}</td>
                    <td className="py-3.5 px-4 font-mono">{ft.waterCapacityLiters} L</td>
                    <td className="py-3.5 px-4 font-mono">{ft.foamCapacityLiters} L</td>
                    <td className="py-3.5 px-4 font-mono">{ft.ladderHeightMeters ? `${ft.ladderHeightMeters}m` : 'N/A'}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          ft.status === 'AVAILABLE'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {ft.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'disaster' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Team Code</th>
                <th className="py-3 px-4">Battalion Name</th>
                <th className="py-3 px-4">Specialization</th>
                <th className="py-3 px-4">Headquarters</th>
                <th className="py-3 px-4">Members</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {disasterTeams.map((dt) => (
                <tr key={dt.id} className="hover:bg-slate-800/40">
                  <td className="py-3.5 px-4 font-mono font-bold text-red-400">{dt.teamCode}</td>
                  <td className="py-3.5 px-4 font-bold text-white">{dt.name}</td>
                  <td className="py-3.5 px-4 text-slate-300">{dt.teamType}</td>
                  <td className="py-3.5 px-4 text-slate-400">{dt.headquarters}</td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-white">{dt.memberCount} Personnel</td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        dt.status === 'AVAILABLE'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-amber-500/20 text-amber-400'
                      }`}
                    >
                      {dt.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'shelters' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b101d] text-slate-400 uppercase font-semibold border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Shelter Name</th>
                <th className="py-3 px-4">Address</th>
                <th className="py-3 px-4">Total Capacity</th>
                <th className="py-3 px-4">Current Occupancy</th>
                <th className="py-3 px-4">Available Space</th>
                <th className="py-3 px-4">Emergency Phone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {shelters.map((s) => (
                <tr key={s.id} className="hover:bg-slate-800/40">
                  <td className="py-3.5 px-4 font-bold text-white">{s.name}</td>
                  <td className="py-3.5 px-4 text-slate-400">{s.address}</td>
                  <td className="py-3.5 px-4 font-mono font-bold text-white">{s.capacity} People</td>
                  <td className="py-3.5 px-4 font-mono text-purple-400">{s.currentOccupancy}</td>
                  <td className="py-3.5 px-4 font-mono font-bold text-emerald-400">{s.availableCapacity} Free</td>
                  <td className="py-3.5 px-4 text-slate-400">{s.contactPhone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h4 className="text-sm font-bold text-white uppercase tracking-wider">
              Add New {subTab.toUpperCase().slice(0, -1)}
            </h4>

            <form onSubmit={handleAddSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Facility / Unit Name</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="North Pune Medical Outpost"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Identifier Code</label>
                <input
                  type="text"
                  required
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  placeholder="NAMO-01"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Street Address</label>
                <input
                  type="text"
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="Shivajinagar, Pune North"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Emergency Phone</label>
                <input
                  type="text"
                  required
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="+91-20-8000100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={formLat}
                    onChange={(e) => setFormLat(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={formLng}
                    onChange={(e) => setFormLng(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              {subTab === 'hospitals' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Total Beds</label>
                    <input
                      type="number"
                      required
                      value={formTotalBeds}
                      onChange={(e) => setFormTotalBeds(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Available Beds</label>
                    <input
                      type="number"
                      required
                      value={formAvailableBeds}
                      onChange={(e) => setFormAvailableBeds(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                >
                  Save Resource
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
