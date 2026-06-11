import { useEffect, useRef, useState } from 'react'
import './App.css'

function haversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

export default function App() {
  const [targets, setTargets] = useState([])
  const [newName, setNewName] = useState('')
  const [newLat, setNewLat] = useState('')
  const [newLon, setNewLon] = useState('')
  const [newRadius] = useState(100)
  const [newMessage, setNewMessage] = useState('')
  const [method, setMethod] = useState('email')
  const [destination, setDestination] = useState('')
  const [watching, setWatching] = useState(false)
  const [lastDistances, setLastDistances] = useState({})
  const [status, setStatus] = useState('idle')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)

  const watchIdRef = useRef(null)
  const triggeredRef = useRef({})
  const mapRef = useRef(null)
  const newMarkerRef = useRef(null)
  const targetLayerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.L) return
    if (mapRef.current) return
    try {
      mapRef.current = window.L.map('map', { zoomControl: false }).setView([20, 78], 5)
      window.L.tileLayer('https://{s}.google.com/vt/lyrs=s,h&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        attribution: '&copy; Google Maps',
      }).addTo(mapRef.current)

      window.L.control.zoom({ position: 'bottomright' }).addTo(mapRef.current)

      mapRef.current.on('click', function (e) {
        const { lat, lng } = e.latlng
        setNewLat(lat.toFixed(6))
        setNewLon(lng.toFixed(6))
        if (newMarkerRef.current) newMarkerRef.current.setLatLng(e.latlng)
        else newMarkerRef.current = window.L.marker(e.latlng).addTo(mapRef.current)
      })

      targetLayerRef.current = window.L.layerGroup().addTo(mapRef.current)
    } catch (e) {
      console.error('map init error', e)
    }
  }, [])

  useEffect(() => {
    if (!targetLayerRef.current || !window.L) return
    try {
      targetLayerRef.current.clearLayers()
      const bounds = []
      targets.forEach((t) => {
        const lat = parseFloat(t.lat)
        const lon = parseFloat(t.lon)
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          const m = window.L.marker([lat, lon]).addTo(targetLayerRef.current)
          m.bindPopup(`<b style="color:#0f172a">${t.name}</b><br>${t.radius}m radius`)
          window.L.circle([lat, lon], {
            radius: t.radius,
            color: '#38bdf8',
            weight: 1,
            fillColor: '#38bdf8',
            fillOpacity: 0.15
          }).addTo(targetLayerRef.current)
          bounds.push([lat, lon])
        }
      })
      if (bounds.length > 0 && mapRef.current) {
        // mapRef.current.fitBounds(bounds, { padding: [50, 50] })
      }
    } catch (e) {
      console.error('update markers error', e)
    }
  }, [targets])

  async function sendNotification(payload) {
    try {
      const url = method === 'sms' ? '/notify/sms' : '/notify/email'
      const res = await fetch(`http://localhost:4000${url}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      return res.ok
    } catch (e) {
      console.error('notify error', e)
      return false
    }
  }

  function playSound() {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)()
      const oscillator = audioCtx.createOscillator()
      const gainNode = audioCtx.createGain()
      oscillator.connect(gainNode)
      gainNode.connect(audioCtx.destination)
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(880, audioCtx.currentTime) // A5
      gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime)
      oscillator.start()
      oscillator.stop(audioCtx.currentTime + 0.5)
    } catch (e) {
      console.error('Sound error', e)
    }
  }

  function showLocalNotification({ name, distance, lat, lon, message }) {
    if (!('Notification' in window)) return
    if (Notification.permission !== 'granted') return
    new Notification(`Arrived at ${name}!`, {
      body: `${message ? `Reminder: ${message}\n` : ''}You have reached the surrounding of ${name} (${Math.round(distance)}m away).`,
      icon: '/vite.svg'
    })
    playSound()
  }

  function handlePosition(pos) {
    const lat = pos.coords.latitude
    const lon = pos.coords.longitude
    if (!targets || targets.length === 0) return

    const newDistances = { ...lastDistances }
    targets.forEach((t) => {
      const dist = haversineDistance(lat, lon, parseFloat(t.lat), parseFloat(t.lon))
      newDistances[t.id] = Math.round(dist)

      const isNear = dist <= Number(t.radius)
      if (isNear && !triggeredRef.current[t.id]) {
        triggeredRef.current[t.id] = true
        setStatus('triggered')
        sendNotification({ method, destination, lat, lon, distance: dist, target: t, message: t.message })
        showLocalNotification({ name: t.name, distance: dist, lat, lon, message: t.message })
      }
    })
    setLastDistances(newDistances)
  }

  function startWatching() {
    if (!navigator.geolocation) {
      setStatus('error')
      return
    }
    setStatus('watching')
    setWatching(true)
    triggeredRef.current = {}
    if ('Notification' in window && Notification.permission !== 'granted') {
      Notification.requestPermission()
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      handlePosition,
      (err) => {
        setStatus('error')
        console.error(err)
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    )
  }

  function stopWatching() {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    setWatching(false)
    setStatus('idle')
  }

  const [userMarker, setUserMarker] = useState(null)

  function locateMe() {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        if (mapRef.current) {
          mapRef.current.flyTo([latitude, longitude], 15)

          if (userMarker) {
            userMarker.setLatLng([latitude, longitude])
          } else {
            const m = window.L.marker([latitude, longitude], {
              icon: window.L.divIcon({
                className: 'user-location-marker',
                html: '<div style="width: 12px; height: 12px; background: #38bdf8; border: 2px solid white; border-radius: 50%; box-shadow: 0 0 10px rgba(56, 189, 248, 0.8);"></div>',
                iconSize: [12, 12]
              })
            }).addTo(mapRef.current)
            setUserMarker(m)
          }
        }
      },
      (err) => {
        alert('Unable to retrieve your location: ' + err.message)
      },
      { enableHighAccuracy: true }
    )
  }

  async function handleSearch(e) {
    if (e) e.preventDefault()
    if (!searchQuery.trim()) return

    setIsSearching(true)
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=5`)
      const data = await response.json()
      setSearchResults(data)
    } catch (err) {
      console.error('Search error:', err)
      alert('Failed to search location. Please try again.')
    } finally {
      setIsSearching(false)
    }
  }

  function selectResult(res) {
    const lat = parseFloat(res.lat)
    const lon = parseFloat(res.lon)
    setNewLat(lat.toFixed(6))
    setNewLon(lon.toFixed(6))
    setNewName(res.display_name.split(',')[0])
    setSearchResults([])
    setSearchQuery('')

    if (mapRef.current) {
      mapRef.current.flyTo([lat, lon], 15)
      if (newMarkerRef.current) {
        newMarkerRef.current.setLatLng([lat, lon])
      } else {
        newMarkerRef.current = window.L.marker([lat, lon]).addTo(mapRef.current)
      }
    }
  }

  function addTarget() {
    if (!newLat || !newLon || !newName) return
    const id = Date.now().toString()
    const t = { id, name: newName, lat: newLat, lon: newLon, radius: newRadius, message: newMessage }
    setTargets((s) => [...s, t])
    setNewName('')
    setNewMessage('')
    setNewLat('')
    setNewLon('')
    if (mapRef.current) {
      mapRef.current.flyTo([parseFloat(t.lat), parseFloat(t.lon)], 15)
    }
  }

  function removeTarget(id) {
    setTargets((s) => s.filter((t) => t.id !== id))
    setLastDistances((d) => {
      const copy = { ...d }
      delete copy[id]
      return copy
    })
    if (triggeredRef.current[id]) delete triggeredRef.current[id]
  }

  return (
    <div className="app-container">
      <aside className="sidebar glass-effect">
        <header className="logo-container">
          <div className="logo-icon">G</div>
          <h1>Geo-Reminder</h1>
        </header>

        <section>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 className="section-title" style={{ margin: 0 }}>New Reminder</h2>
            <button className="btn-secondary" style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem' }} onClick={locateMe}>
              Locate Me
            </button>
          </div>
          <div className="form-group">
            <div className="search-container">
              <form onSubmit={handleSearch} style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search place (e.g. London Eye)"
                  style={{ flex: 1 }}
                />
                <button
                  type="submit"
                  className="btn-secondary"
                  style={{ padding: '0.5rem', minWidth: '60px' }}
                  disabled={isSearching}
                >
                  {isSearching ? '...' : 'Search'}
                </button>
              </form>

              {searchResults.length > 0 && (
                <div className="search-results glass-effect">
                  {searchResults.map((res, i) => (
                    <div
                      key={i}
                      className="search-item"
                      onClick={() => selectResult(res)}
                    >
                      <div className="search-item-name">{res.display_name.split(',')[0]}</div>
                      <div className="search-item-desc">{res.display_name}</div>
                    </div>
                  ))}
                  <button
                    className="btn-text"
                    style={{ width: '100%', padding: '0.5rem', fontSize: '0.7rem' }}
                    onClick={() => setSearchResults([])}
                  >
                    Clear Results
                  </button>
                </div>
              )}
            </div>

            <div style={{ height: '1rem' }}></div>

            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Destination Name (e.g. Home)"
            />
            <div className="row-group">
              <input value={newLat} onChange={(e) => setNewLat(e.target.value)} placeholder="Latitude" />
              <input value={newLon} onChange={(e) => setNewLon(e.target.value)} placeholder="Longitude" />
            </div>
            <input
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Message (e.g. Buy milk)"
            />
            <button className="btn-primary" onClick={addTarget}>Add Geofence</button>
          </div>
        </section>

        <section>
          <h2 className="section-title">Notification Settings</h2>
          <div className="form-group">
            <div className="row-group">
              <select value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="email">Email</option>
                <option value="sms">SMS</option>
              </select>
              <input
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Destination"
              />
            </div>
            <div className="row-group" style={{ marginTop: '0.5rem' }}>
              <button
                className="btn-secondary"
                onClick={startWatching}
                disabled={watching}
              >
                Start Tracking
              </button>
              <button
                className="btn-secondary"
                onClick={stopWatching}
                disabled={!watching}
              >
                Stop
              </button>
            </div>
          </div>
        </section>

        <section style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 className="section-title" style={{ margin: 0 }}>Active Targets</h2>
            <span className={`status-badge status-${status}`}>{status}</span>
          </div>

          <div className="target-list">
            {targets.length === 0 && (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', textAlign: 'center', marginTop: '2rem' }}>
                No active geofences.<br />Click on the map to add one.
              </p>
            )}
            {[...targets]
              .sort((a, b) => {
                const distA = lastDistances[a.id] ?? Infinity;
                const distB = lastDistances[b.id] ?? Infinity;
                return distA - distB;
              })
              .map((t) => {
                const dist = lastDistances[t.id]
                const near = typeof dist === 'number' && dist <= t.radius
                return (
                  <div key={t.id} className="glass-card target-card animate-fade-in">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <h3 style={{ fontSize: '1rem', marginBottom: '0.25rem' }}>{t.name}</h3>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {t.lat}, {t.lon}
                        </p>
                        {t.message && (
                          <p style={{ fontSize: '0.85rem', marginTop: '0.5rem', fontStyle: 'italic', color: 'var(--text-primary)' }}>
                            "{t.message}"
                          </p>
                        )}
                      </div>
                      <button className="remove-btn" onClick={() => removeTarget(t.id)}>Remove</button>
                    </div>
                    <div style={{ marginTop: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.85rem', color: near ? 'var(--success)' : 'var(--text-primary)' }}>
                        {dist != null ? `${dist}m away` : 'Calculating...'}
                      </span>
                      {near && <span className="status-badge status-triggered">Arrived</span>}
                    </div>
                  </div>
                )
              })}
          </div>
        </section>
      </aside>

      <main className="main-content">
        <div id="map"></div>
      </main>
    </div>
  )
}

