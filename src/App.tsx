import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  onAuthStateChanged
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  onSnapshot, 
  updateDoc, 
  arrayUnion,
  getDoc
} from 'firebase/firestore';
import { 
  Users, 
  Play, 
  Plus, 
  Image as ImageIcon, 
  Trash2, 
  Copy, 
  Crown,
  Settings,
  Check,
  X,
  Move
} from 'lucide-react';

// --- TUS DATOS DE FIREBASE ---
const firebaseConfig = {
  apiKey: "AIzaSyCR8E-TAwmV-Xr7LrxCaJ-CFu1eAPMuGbs",
  authDomain: "tier-party-host.firebaseapp.com",
  projectId: "tier-party-host",
  storageBucket: "tier-party-host.firebasestorage.app",
  messagingSenderId: "705198240746",
  appId: "1:705198240746:web:8b12d63b1a47d6f50b7893",
  measurementId: "G-YLSVC5XYBB"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Identificador para tu app (esto separa tus datos de otros en la misma DB)
const appId = 'tier-party-game-v1';

// --- TIPOS ---
type ItemType = 'text' | 'image';

interface TierItem {
  id: string;
  content: string;
  type: ItemType;
}

interface TierRow {
  id: string;
  label: string;
  color: string;
  items: TierItem[];
}

interface Player {
  uid: string;
  name: string;
  isHost: boolean;
}

interface RoomData {
  code: string;
  status: 'waiting' | 'playing';
  hostId: string;
  players: Player[];
  tiers: TierRow[];
  pool: TierItem[];
  maxPlayers: number;
}

const TIER_COLORS = [
  'bg-red-500', 'bg-orange-500', 'bg-yellow-400', 'bg-green-500', 
  'bg-blue-400', 'bg-gray-500', 'bg-purple-500', 'bg-pink-500'
];

// --- COMPONENTE PRINCIPAL ---
export default function App() {
  const [user, setUser] = useState<any>(null);
  const [view, setView] = useState<'lobby' | 'setup' | 'game'>('lobby');
  const [roomCode, setRoomCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [roomData, setRoomData] = useState<RoomData | null>(null);
  const [error, setError] = useState('');
  
  // Configuración
  const [newTierName, setNewTierName] = useState('');
  const [newItemContent, setNewItemContent] = useState('');
  const [newItemType, setNewItemType] = useState<ItemType>('text');

  // Selección
  const [selectedItem, setSelectedItem] = useState<{ item: TierItem, source: 'pool' | string } | null>(null);

  // --- AUTENTICACIÓN ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        await signInAnonymously(auth);
      } catch (err) {
        console.error("Auth error", err);
        setError("Error de conexión al iniciar sesión.");
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubscribe();
  }, []);

  // --- ESCUCHAR SALA ---
  useEffect(() => {
    if (!user || !roomCode || roomCode.length < 4) return;

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', `room_${roomCode}`);
    
    const unsubscribe = onSnapshot(roomRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as RoomData;
        setRoomData(data);
        
        if (data.status === 'playing' && view !== 'game') {
          setView('game');
        } else if (data.status === 'waiting' && view === 'lobby' && data.players.some(p => p.uid === user.uid)) {
          setView('setup'); 
        }
      } else {
        if (view !== 'lobby') {
          setRoomData(null);
          setView('lobby');
          setError("La sala ha sido cerrada o no existe.");
        }
      }
    }, (err) => {
      console.error("Firestore error", err);
      setError("Error sincronizando datos.");
    });

    return () => unsubscribe();
  }, [user, roomCode, view]);

  // --- LOGICA ---
  const generateCode = () => Math.random().toString(36).substring(2, 6).toUpperCase();

  const createRoom = async () => {
    if (!user || !playerName.trim()) {
      setError("Por favor ingresa un nombre.");
      return;
    }
    setError('');
    const code = generateCode();
    const newRoom: RoomData = {
      code,
      status: 'waiting',
      hostId: user.uid,
      players: [{ uid: user.uid, name: playerName, isHost: true }],
      maxPlayers: 10,
      tiers: [
        { id: 't1', label: 'S', color: TIER_COLORS[0], items: [] },
        { id: 't2', label: 'A', color: TIER_COLORS[1], items: [] },
        { id: 't3', label: 'B', color: TIER_COLORS[2], items: [] },
        { id: 't4', label: 'C', color: TIER_COLORS[3], items: [] },
      ],
      pool: []
    };

    try {
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'rooms', `room_${code}`), newRoom);
      setRoomCode(code);
      setView('setup');
    } catch (e) {
      console.error(e);
      setError("No se pudo crear la sala.");
    }
  };

  const joinRoom = async () => {
    if (!user || !playerName.trim() || !roomCode.trim()) {
      setError("Nombre y código requeridos.");
      return;
    }
    const code = roomCode.toUpperCase();
    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', `room_${code}`);
    
    try {
      const snap = await getDoc(roomRef);
      if (!snap.exists()) {
        setError("Sala no encontrada.");
        return;
      }
      
      const data = snap.data() as RoomData;
      const isAlreadyIn = data.players.find(p => p.uid === user.uid);
      if (isAlreadyIn) {
        setRoomCode(code);
        setView(data.status === 'playing' ? 'game' : 'setup');
        return;
      }

      if (data.players.length >= data.maxPlayers) {
        setError("Sala llena.");
        return;
      }

      const newPlayer = { uid: user.uid, name: playerName, isHost: false };
      await updateDoc(roomRef, { players: arrayUnion(newPlayer) });
      setRoomCode(code);
    } catch (e) {
      console.error(e);
      setError("Error al unirse.");
    }
  };

  const updateRoomSettings = async (updates: Partial<RoomData>) => {
    if (!roomData) return;
    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', `room_${roomData.code}`);
    try { await updateDoc(roomRef, updates); } catch (e) { console.error(e); }
  };

  const addTier = () => {
    if (!newTierName.trim() || !roomData) return;
    const newTier: TierRow = {
      id: Date.now().toString(),
      label: newTierName,
      color: TIER_COLORS[roomData.tiers.length % TIER_COLORS.length],
      items: []
    };
    updateRoomSettings({ tiers: [...roomData.tiers, newTier] });
    setNewTierName('');
  };

  const removeTier = (tierId: string) => {
    if (!roomData) return;
    const tierToRemove = roomData.tiers.find(t => t.id === tierId);
    const recoveredItems = tierToRemove ? tierToRemove.items : [];
    updateRoomSettings({
      tiers: roomData.tiers.filter(t => t.id !== tierId),
      pool: [...roomData.pool, ...recoveredItems]
    });
  };

  const addItemToPool = () => {
    if (!newItemContent.trim() || !roomData) return;
    const newItem: TierItem = {
      id: Date.now().toString() + Math.random(),
      content: newItemContent,
      type: newItemType
    };
    updateRoomSettings({ pool: [...roomData.pool, newItem] });
    setNewItemContent('');
  };

  const removeItemFromPool = (itemId: string) => {
    if (!roomData) return;
    updateRoomSettings({ pool: roomData.pool.filter(i => i.id !== itemId) });
  };

  const startGame = () => updateRoomSettings({ status: 'playing' });

  // --- MOVIMIENTO ---
  const handleSelect = (item: TierItem, source: 'pool' | string) => {
    if (selectedItem && selectedItem.item.id === item.id) setSelectedItem(null);
    else setSelectedItem({ item, source });
  };

  const handleMoveToTier = async (targetTierId: string) => {
    if (!selectedItem || !roomData) return;
    const { item, source } = selectedItem;
    let newPool = [...roomData.pool];
    let newTiers = roomData.tiers.map(t => ({ ...t, items: [...t.items] }));

    if (source === 'pool') newPool = newPool.filter(i => i.id !== item.id);
    else {
      const idx = newTiers.findIndex(t => t.id === source);
      if (idx > -1) newTiers[idx].items = newTiers[idx].items.filter(i => i.id !== item.id);
    }

    const targetIdx = newTiers.findIndex(t => t.id === targetTierId);
    if (targetIdx > -1) newTiers[targetIdx].items.push(item);

    setSelectedItem(null);
    await updateRoomSettings({ pool: newPool, tiers: newTiers });
  };

  const handleMoveToPool = async () => {
    if (!selectedItem || !roomData || selectedItem.source === 'pool') return;
    const { item, source } = selectedItem;
    let newTiers = roomData.tiers.map(t => ({ ...t, items: [...t.items] }));
    const idx = newTiers.findIndex(t => t.id === source);
    if (idx > -1) newTiers[idx].items = newTiers[idx].items.filter(i => i.id !== item.id);

    setSelectedItem(null);
    await updateRoomSettings({ pool: [...roomData.pool, item], tiers: newTiers });
  };

  const renderItem = (item: TierItem, sourceId: string) => {
    const isSelected = selectedItem?.item.id === item.id;
    return (
      <div 
        key={item.id}
        onClick={() => handleSelect(item, sourceId)}
        className={`
          cursor-pointer relative group transition-all duration-200 transform
          ${isSelected ? 'ring-4 ring-yellow-400 scale-105 z-10 shadow-lg' : 'hover:scale-105 hover:shadow-md'}
          ${item.type === 'text' ? 'bg-gray-700 p-2 rounded-md text-white font-medium text-sm min-w-[80px] text-center' : 'w-20 h-20 bg-gray-800 rounded-md overflow-hidden'}
        `}
      >
        {item.type === 'image' ? (
          <img src={item.content} alt="item" className="w-full h-full object-cover" onError={(e) => (e.currentTarget.src = 'https://placehold.co/100?text=?')} />
        ) : (
          <span>{item.content}</span>
        )}
        {isSelected && <div className="absolute -top-2 -right-2 bg-yellow-400 text-black rounded-full p-0.5"><Check size={12} /></div>}
      </div>
    );
  };

  // --- VISTAS ---
  if (view === 'lobby') {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-800 p-8 rounded-2xl shadow-2xl border border-slate-700">
          <h1 className="text-4xl font-black text-center mb-2 bg-gradient-to-r from-pink-500 to-violet-500 bg-clip-text text-transparent">Tier Party</h1>
          <p className="text-slate-400 text-center mb-8">Clasifica cosas con amigos.</p>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">Tu Nombre</label>
              <input type="text" value={playerName} onChange={(e) => setPlayerName(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 outline-none" placeholder="Ej. Juan" />
            </div>
            <div className="grid grid-cols-2 gap-4 pt-4">
              <button onClick={createRoom} className="flex flex-col items-center justify-center p-4 bg-violet-600 hover:bg-violet-700 rounded-xl transition shadow-lg group">
                <Crown className="mb-2 group-hover:scale-110 transition" /><span className="font-bold">Crear</span>
              </button>
              <div className="flex flex-col space-y-2">
                <input type="text" value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase())} placeholder="CÓDIGO" className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-center font-mono tracking-widest uppercase outline-none" maxLength={4} />
                <button onClick={joinRoom} className="w-full bg-slate-700 hover:bg-slate-600 p-2 rounded-lg font-bold transition flex items-center justify-center gap-2"><Users size={16} /> Unirse</button>
              </div>
            </div>
            {error && <div className="bg-red-500/20 text-red-200 p-3 rounded-lg text-sm text-center">{error}</div>}
          </div>
        </div>
      </div>
    );
  }

  if (view === 'setup' && roomData) {
    const isHost = roomData.hostId === user?.uid;
    return (
      <div className="min-h-screen bg-slate-900 text-white p-4 md:p-8">
        <header className="flex justify-between items-center mb-8 bg-slate-800 p-4 rounded-xl border border-slate-700">
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2"><span className="bg-slate-700 px-2 py-1 rounded text-sm font-mono text-violet-300">#{roomData.code}</span> Sala</h2>
            <p className="text-slate-400 text-sm">{roomData.players.length} Jugadores</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => navigator.clipboard.writeText(roomData.code)} className="p-2 hover:bg-slate-700 rounded-lg text-slate-300"><Copy size={20} /></button>
            {isHost && <button onClick={startGame} className="bg-green-500 hover:bg-green-600 text-black font-bold px-4 py-2 rounded-lg flex items-center gap-2"><Play size={18} /> Iniciar</button>}
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            <div className="bg-slate-800 rounded-xl p-6 border border-slate-700">
              <h3 className="font-bold mb-4 flex items-center gap-2 text-violet-300"><Users size={18}/> Jugadores</h3>
              <ul className="space-y-2">{roomData.players.map(p => <li key={p.uid} className="flex justify-between bg-slate-900/50 p-2 rounded">{p.name} {p.isHost && <Crown size={14} className="text-yellow-400"/>}</li>)}</ul>
            </div>
            {isHost && (
              <div className="bg-slate-800 rounded-xl p-6 border border-slate-700">
                <h3 className="font-bold mb-4 flex items-center gap-2 text-violet-300"><Settings size={18}/> Tiers</h3>
                <div className="flex gap-2 mb-4">
                  <input type="text" value={newTierName} onChange={(e) => setNewTierName(e.target.value)} placeholder="Nombre" className="flex-1 bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm" />
                  <button onClick={addTier} className="bg-violet-600 px-3 rounded"><Plus size={18}/></button>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">{roomData.tiers.map(tier => <div key={tier.id} className="flex items-center gap-2"><div className={`w-8 h-8 rounded flex justify-center items-center font-bold text-sm ${tier.color}`}>{tier.label[0]}</div><span className="flex-1 text-sm">{tier.label}</span><button onClick={() => removeTier(tier.id)} className="text-red-400 hover:bg-slate-700 p-1 rounded"><Trash2 size={14}/></button></div>)}</div>
              </div>
            )}
          </div>
          <div className="lg:col-span-2 bg-slate-800 rounded-xl p-6 border border-slate-700 flex flex-col h-[600px]">
            <h3 className="font-bold mb-4 flex items-center gap-2 text-violet-300"><ImageIcon size={18}/> Ítems ({roomData.pool.length})</h3>
            {isHost ? (
              <div className="flex flex-col sm:flex-row gap-3 mb-6 bg-slate-900 p-4 rounded-lg">
                <select value={newItemType} onChange={(e) => setNewItemType(e.target.value as ItemType)} className="bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm"><option value="text">Texto</option><option value="image">Imagen URL</option></select>
                <input type="text" value={newItemContent} onChange={(e) => setNewItemContent(e.target.value)} placeholder={newItemType === 'image' ? "https://..." : "Texto"} className="flex-1 bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm" onKeyDown={(e) => e.key === 'Enter' && addItemToPool()} />
                <button onClick={addItemToPool} className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded text-sm font-bold">Agregar</button>
              </div>
            ) : <div className="mb-6 bg-slate-900/50 p-4 rounded text-center text-slate-400 italic">El host está configurando...</div>}
            <div className="flex-1 bg-slate-900/50 rounded-lg p-4 overflow-y-auto border border-slate-700/50">
               <div className="flex flex-wrap gap-3">{roomData.pool.map(item => <div key={item.id} className="relative group">{item.type === 'image' ? <div className="w-16 h-16 bg-slate-800 rounded overflow-hidden"><img src={item.content} className="w-full h-full object-cover"/></div> : <span className="bg-slate-700 px-3 py-1 rounded text-sm inline-block">{item.content}</span>}{isHost && <button onClick={() => removeItemFromPool(item.id)} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100"><X size={12} /></button>}</div>)}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'game' && roomData) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col md:flex-row overflow-hidden">
        <div className={`flex-shrink-0 bg-slate-900 border-r border-slate-800 flex flex-col transition-all duration-300 ${selectedItem?.source !== 'pool' && selectedItem ? 'w-20 opacity-50' : 'w-24 md:w-48'}`}>
          <div className="p-3 border-b border-slate-800 font-bold text-center text-slate-400 text-sm">POOL</div>
          <div className="flex-1 overflow-y-auto p-3 space-y-3 flex flex-col items-center custom-scrollbar" onClick={() => { if (selectedItem && selectedItem.source !== 'pool') handleMoveToPool(); }}>
            {roomData.pool.map(item => renderItem(item, 'pool'))}
            {selectedItem && selectedItem.source !== 'pool' && <div className="mt-4 p-4 border-2 border-dashed border-slate-700 rounded-lg w-full text-center text-slate-500 text-xs animate-pulse">Devolver</div>}
          </div>
        </div>
        <div className="flex-1 flex flex-col h-screen overflow-y-auto bg-slate-950 custom-scrollbar pb-20">
          <div className="p-4 flex justify-between items-center sticky top-0 bg-slate-950/90 backdrop-blur z-20 border-b border-slate-800/50">
             <div><h1 className="font-bold text-lg text-slate-200">Tier Party</h1><div className="flex -space-x-2 mt-1">{roomData.players.map(p => <div key={p.uid} className="w-6 h-6 rounded-full bg-violet-600 border-2 border-slate-950 flex items-center justify-center text-[10px] font-bold" title={p.name}>{p.name[0]}</div>)}</div></div>
             {selectedItem && <div className="bg-violet-600/20 border border-violet-500/50 text-violet-200 px-4 py-2 rounded-full text-sm animate-pulse flex items-center gap-2"><Move size={16}/> Mover ítem</div>}
          </div>
          <div className="p-2 md:p-6 space-y-2">
            {roomData.tiers.map((tier) => (
              <div key={tier.id} className="flex min-h-[100px] md:min-h-[120px] bg-slate-900 rounded-lg overflow-hidden border border-slate-800 shadow-sm">
                <div className={`${tier.color} w-20 md:w-32 flex items-center justify-center text-slate-900 font-black text-2xl md:text-4xl shadow-inner select-none`}>{tier.label}</div>
                <div className={`flex-1 p-2 flex flex-wrap gap-2 items-center transition-colors duration-200 ${selectedItem ? 'bg-slate-800/50 cursor-pointer hover:bg-slate-800' : ''}`} onClick={() => { if (selectedItem) handleMoveToTier(tier.id); }}>
                  {tier.items.map(item => renderItem(item, tier.id))}
                  {selectedItem && <div className="w-16 h-16 md:w-20 md:h-20 border-2 border-dashed border-white/10 rounded-lg flex items-center justify-center text-white/10"><Plus /></div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return <div className="text-white min-h-screen bg-slate-900 flex items-center justify-center">Cargando...</div>;
}