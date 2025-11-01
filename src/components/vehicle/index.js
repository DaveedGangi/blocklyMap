// AnimatedRouteMap.jsx
import React, { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import polyline from "@mapbox/polyline";

/**
 * AnimatedRouteMap
 * Props: encoded (string) - encoded polyline OR coords (array of [lng,lat])
 * speedMetersPerSecond (number) - desired speed (m/s)
 */
export default function AnimatedRouteMap({ encoded, coords, speedMetersPerSecond = 10 }) {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const animationRef = useRef(null);
  const [route, setRoute] = useState([]); // array of [lng, lat]
  const [playing, setPlaying] = useState(true);

  // decode if encoded is provided
  useEffect(() => {
    if (encoded) {
      // @mapbox/polyline decode returns [lat, lng]
      const dec = polyline.decode(encoded).map(([lat, lng]) => [lng, lat]);
      setRoute(dec);
    } else if (coords) {
      setRoute(coords);
    }
  }, [encoded, coords]);

  // init map
  useEffect(() => {
    if (!route || route.length === 0) return;

    mapboxgl.accessToken = process.env.REACT_APP_MAPBOX_TOKEN || "YOUR_MAPBOX_TOKEN";
    if (mapRef.current) return; // already initialized

    const first = route[0];
    mapRef.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: "mapbox://styles/mapbox/streets-v11",
      center: first,
      zoom: 12,
    });

    mapRef.current.on("load", () => {
      // add the route as a line
      mapRef.current.addSource("route", {
        type: "geojson",
        data: {
          type: "Feature",
          geometry: { type: "LineString", coordinates: route },
        },
      });

      mapRef.current.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-width": 4 },
      });

      // marker at start
      markerRef.current = new mapboxgl.Marker({ anchor: "center" })
        .setLngLat(route[0])
        .addTo(mapRef.current);

      // fit to route
      const bounds = route.reduce(
        (b, coord) => b.extend(coord),
        new mapboxgl.LngLatBounds(route[0], route[0])
      );
      mapRef.current.fitBounds(bounds, { padding: 40 });
    });

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [route]);

  // Animation helper: compute distances between points
  function haversineDistance([lng1, lat1], [lng2, lat2]) {
    const toR = (deg) => (deg * Math.PI) / 180;
    const R = 6371000; // meters
    const dLat = toR(lat2 - lat1);
    const dLng = toR(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  // interpolation between two coords
  function lerp([lng1, lat1], [lng2, lat2], t) {
    return [lng1 + (lng2 - lng1) * t, lat1 + (lat2 - lat1) * t];
  }

  // core animation loop
  useEffect(() => {
    if (!route || route.length < 2 || !markerRef.current || !mapRef.current) return;

    let idx = 0; // segment index from point idx -> idx+1
    let segStartTime = performance.now();
    let segLenMeters = haversineDistance(route[0], route[1]);
    let segDurationMs = (segLenMeters / speedMetersPerSecond) * 1000;

    function step(now) {
      if (!playing) {
        animationRef.current = requestAnimationFrame(step);
        segStartTime = now - (now - segStartTime); // keep times in sync
        return;
      }

      const elapsed = now - segStartTime;
      const t = Math.min(1, elapsed / segDurationMs);
      const p = lerp(route[idx], route[idx + 1], t);
      markerRef.current.setLngLat(p);

      if (t >= 1) {
        // move to next segment
        if (idx + 1 >= route.length - 1) {
          // reached end — stop or loop
          // for demo we loop back to start
          idx = 0;
          segStartTime = now;
          segLenMeters = haversineDistance(route[0], route[1]);
          segDurationMs = (segLenMeters / speedMetersPerSecond) * 1000;
        } else {
          idx += 1;
          segStartTime = now;
          segLenMeters = haversineDistance(route[idx], route[idx + 1]);
          segDurationMs = (segLenMeters / speedMetersPerSecond) * 1000;
        }
      }

      animationRef.current = requestAnimationFrame(step);
    }

    animationRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animationRef.current);
  }, [route, speedMetersPerSecond, playing]);

  return (
    <div style={{ height: "100%", width: "100%", position: "relative" }}>
      <div style={{ position: "absolute", zIndex: 2, padding: 8 }}>
        <button onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</button>
        <label style={{ marginLeft: 8 }}>
          Speed (m/s):
          <input
            type="range"
            min="1"
            max="40"
            defaultValue={speedMetersPerSecond}
            onChange={(e) => {
              // NB: Directly setting state would re-trigger animation - for demo you can lift speed state up.
              // Here we do a quick page reload-less update: not implemented; keep speed prop-controlled.
              // For production, lift speed to parent and re-render component.
              console.warn("Change speed by re-rendering component with new prop.");
            }}
          />
        </label>
      </div>
      <div ref={mapContainer} style={{ height: "600px", width: "100%" }} />
    </div>
  );
}
