/// Municipal service coverage polygon for Pune (PMC + PCMC twin-city area).
/// Matches `PMC_PCMC_BOUNDARY_POLYGON` in `shared/src/constants.ts`.
const List<({double lat, double lng})> pmcPcmcBoundaryPolygon = [
  (lat: 18.685, lng: 73.745), // Ravet / Dehu Road NW
  (lat: 18.695, lng: 73.845), // Chikhali / Moshi N
  (lat: 18.645, lng: 73.925), // Charholi / Lohegaon NE
  (lat: 18.590, lng: 73.985), // Wagholi / Kharadi E
  (lat: 18.505, lng: 73.965), // Hadapsar / Manjri E
  (lat: 18.435, lng: 73.915), // Undri / Kondhwa SE
  (lat: 18.405, lng: 73.855), // Katraj / Ambegaon S
  (lat: 18.425, lng: 73.780), // Dhayari / Sinhagad Rd SW
  (lat: 18.490, lng: 73.755), // Warje / Bavdhan W
  (lat: 18.585, lng: 73.715), // Sus / Hinjawadi W
  (lat: 18.640, lng: 73.730), // Wakad / Tathawade NW
];

/// Ray-casting point-in-polygon check returning `true` for any coordinate inside
/// the active Pune (PMC + PCMC) MARCO coverage boundary.
bool isWithinServiceRegion(double pointLat, double pointLng) {
  var inside = false;
  for (var i = 0, j = pmcPcmcBoundaryPolygon.length - 1;
      i < pmcPcmcBoundaryPolygon.length;
      j = i++) {
    final xi = pmcPcmcBoundaryPolygon[i].lng;
    final yi = pmcPcmcBoundaryPolygon[i].lat;
    final xj = pmcPcmcBoundaryPolygon[j].lng;
    final yj = pmcPcmcBoundaryPolygon[j].lat;

    final dy = (yj - yi) == 0 ? 1e-12 : (yj - yi);
    final intersects =
        (yi > pointLat) != (yj > pointLat) &&
        pointLng < ((xj - xi) * (pointLat - yi)) / dy + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}
