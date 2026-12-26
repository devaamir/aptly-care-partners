// App configuration. Change the API base URL here, not in the service code.
//
// Servers:
//   prod:             'https://api.aptly.care/api'
//   dev:              'https://aptly-server.onrender.com/api'
//   android emulator: 'http://10.0.2.2:8000/api'
//   ios simulator:    'http://localhost:8000/api'
import { Platform } from 'react-native';

const PROD_URL = 'https://api.aptly.care/api';

// The server running on this computer (the Android emulator reaches it at
// 10.0.2.2, the iOS simulator at localhost).
export const LOCAL_URL =
  Platform.OS === 'android'
    ? 'http://10.0.2.2:8000/api'
    : 'http://localhost:8000/api';

// Production for every build. To test against the local server, use
// LOCAL_URL here instead.
export const API_BASE_URL = LOCAL_URL;
