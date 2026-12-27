import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  NavigationContainer,
  NavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  createBottomTabNavigator,
  BottomTabNavigationOptions,
  BottomTabBarButtonProps,
} from '@react-navigation/bottom-tabs';
import { appStackHeader } from '../components/AppHeader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SvgProps } from 'react-native-svg';

import { useAppContext } from '../context/AppContext';
import { useFeatures } from '../context/FeaturesContext';
import { colors, typography, fonts } from '../styles/theme';
import { SIZE } from '../themes/sizes';
import { useLayout } from '../themes/layout';

import DashboardIcon from '../assets/icons/dashboard-icon.svg';
import DashboardSelectedIcon from '../assets/icons/dashboard-selected.svg';
import AppointmentIcon from '../assets/icons/appointment-icon.svg';
import AppointmentSelected from '../assets/icons/appointment-selected.svg';
import QueueIcon from '../assets/icons/quemanagment-icon.svg';
import DoctorsIcon from '../assets/icons/doctors-icon.svg';
import DoctorsSelected from '../assets/icons/doctors-selected.svg';
import PatientsIcon from '../assets/icons/patients-icon.svg';

import type {
  RootStackParamList,
  AuthStackParamList,
  MainTabParamList,
  DoctorTabParamList,
  ManagerStackParamList,
  DoctorStackParamList,
} from './types';
import type { UserContext } from '../services/types';

// Screens
import LoginScreen from '../screens/auth/LoginScreen';
import SetPasswordScreen from '../screens/auth/SetPasswordScreen';
import SelectProfileScreen from '../screens/main/SelectProfileScreen';
import DashboardScreen from '../screens/main/DashboardScreen';
import AppointmentsScreen from '../screens/main/AppointmentsScreen';
import QueueScreen from '../screens/main/QueueScreen';
import DoctorsScreen from '../screens/main/DoctorsScreen';
import PatientsScreen from '../screens/main/PatientsScreen';
import SettingsScreen from '../screens/main/SettingsScreen';
import AnalyticsScreen from '../screens/main/AnalyticsScreen';
import NotificationsScreen from '../screens/main/NotificationsScreen';
import LeavesScreen from '../screens/main/LeavesScreen';
import DoctorProfileScreen from '../screens/main/DoctorProfileScreen';
import PatientHistoryScreen from '../screens/main/PatientHistoryScreen';
import SettingsSectionScreen, {
  SECTION_TITLES,
} from '../screens/main/SettingsSectionScreen';
import CreateClinicScreen from '../screens/auth/CreateClinicScreen';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();
const MainTab = createBottomTabNavigator<MainTabParamList>();
const DoctorTab = createBottomTabNavigator<DoctorTabParamList>();
const ManagerStack = createNativeStackNavigator<ManagerStackParamList>();
const DoctorStack = createNativeStackNavigator<DoctorStackParamList>();

// ─── Tab Icon Component & Options ─────────────────────────────────────────────
const ICON_SIZE = SIZE(21);

interface TabIconProps {
  Icon: React.FC<SvgProps>;
  focused?: boolean;
  color: string;
}

function TabIcon({ Icon, color, focused }: TabIconProps) {
  // On tablets the highlight wraps icon + label instead (see TabBarButton)
  const { isWide } = useLayout();
  return (
    <View
      style={[
        styles.tabIconWrapper,
        focused && !isWide && styles.tabIconActive,
      ]}
    >
      <Icon width={ICON_SIZE} height={ICON_SIZE} stroke={color} color={color} />
    </View>
  );
}

function TabBarButton(props: BottomTabBarButtonProps) {
  const { isWide } = useLayout();
  const { children, style, ...rest } = props;
  const focused = Boolean(
    (props as any)['aria-selected'] ?? props.accessibilityState?.selected,
  );
  return (
    <Pressable
      {...rest}
      style={[style, styles.tabBarButton, isWide && styles.tabBarButtonWide]}
      accessibilityState={{ ...props.accessibilityState, selected: focused }}
    >
      {isWide ? (
        // Tablets show the label beside the icon: one pill around both
        <View style={[styles.tabPillWide, focused && styles.tabIconActive]}>
          {children as React.ReactNode}
        </View>
      ) : (
        children
      )}
    </Pressable>
  );
}

function useTabScreenOptions(): BottomTabNavigationOptions {
  const insets = useSafeAreaInsets();
  const { isWide } = useLayout();
  const bottomPadding = Math.max(
    insets.bottom,
    Platform.OS === 'ios' ? SIZE(14) : SIZE(12),
  );
  const tabHeight = SIZE(64) + bottomPadding;

  return {
    tabBarActiveTintColor: '#2879E4',
    tabBarInactiveTintColor: colors.textMuted,
    tabBarStyle: {
      backgroundColor: colors.white,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      height: tabHeight,
      paddingTop: 0,
      paddingBottom: bottomPadding,
      paddingHorizontal: SIZE(4),
      shadowColor: '#101828',
      shadowOffset: { width: 0, height: -2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
      elevation: 6,
    },
    tabBarAllowFontScaling: false,
    // Long names (Appointments) shrink a little instead of being cut off
    tabBarLabel: ({ children, color, focused }) => (
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={[
          styles.tabLabel,
          isWide && styles.tabLabelWide,
          { color, fontFamily: focused ? fonts.semiBold : fonts.medium },
        ]}
      >
        {children}
      </Text>
    ),
    tabBarItemStyle: {
      paddingVertical: SIZE(2),
    },
    tabBarButton: props => <TabBarButton {...props} />,
    headerShown: false,
  };
}

const stackHeaderOptions = (title: string) => ({
  headerShown: true,
  title,
  header: appStackHeader,
});

// ─── Manager Tabs ─────────────────────────────────────────────────────────────
// Tabs for switched-off features are hidden. If every one is off, the
// dashboard stays so the navigator always has a screen.
function ManagerTabs() {
  const tabScreenOptions = useTabScreenOptions();
  const { isOn } = useFeatures();
  const showAppointments = isOn('appointments');
  const showQueue = isOn('queue');
  const showDoctors = isOn('doctors');
  const showDashboard =
    isOn('dashboard') || (!showAppointments && !showQueue && !showDoctors);
  return (
    <MainTab.Navigator screenOptions={tabScreenOptions}>
      {showDashboard && (
        <MainTab.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon
                Icon={focused ? DashboardSelectedIcon : DashboardIcon}
                focused={focused}
                color={color}
              />
            ),
          }}
        />
      )}
      {showAppointments && (
        <MainTab.Screen
          name="Appointments"
          component={AppointmentsScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon
                Icon={focused ? AppointmentSelected : AppointmentIcon}
                focused={focused}
                color={color}
              />
            ),
          }}
        />
      )}
      {showQueue && (
        <MainTab.Screen
          name="Queue"
          component={QueueScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon Icon={QueueIcon} focused={focused} color={color} />
            ),
          }}
        />
      )}
      {showDoctors && (
        <MainTab.Screen
          name="Doctors"
          component={DoctorsScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon
                Icon={focused ? DoctorsSelected : DoctorsIcon}
                focused={focused}
                color={color}
              />
            ),
          }}
        />
      )}
      {isOn('patients') && (
        <MainTab.Screen
          name="Patients"
          component={PatientsScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon Icon={PatientsIcon} focused={focused} color={color} />
            ),
          }}
        />
      )}
    </MainTab.Navigator>
  );
}

// ─── Doctor Tabs ──────────────────────────────────────────────────────────────
function DoctorTabs() {
  const tabScreenOptions = useTabScreenOptions();
  const { isOn } = useFeatures();
  const showQueue = isOn('queue');
  const showAppointments = isOn('appointments');
  const showDashboard = isOn('dashboard') || (!showQueue && !showAppointments);
  return (
    <DoctorTab.Navigator screenOptions={tabScreenOptions}>
      {showDashboard && (
        <DoctorTab.Screen
          name="DoctorDashboard"
          component={DashboardScreen}
          options={{
            title: 'Dashboard',
            tabBarIcon: ({ focused, color }) => (
              <TabIcon
                Icon={focused ? DashboardSelectedIcon : DashboardIcon}
                focused={focused}
                color={color}
              />
            ),
          }}
        />
      )}
      {showQueue && (
        <DoctorTab.Screen
          name="Queue"
          component={QueueScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon Icon={QueueIcon} focused={focused} color={color} />
            ),
          }}
        />
      )}
      {showAppointments && (
        <DoctorTab.Screen
          name="Appointments"
          component={AppointmentsScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon Icon={AppointmentIcon} focused={focused} color={color} />
            ),
          }}
        />
      )}
      {/* Patients for every role, like the web menu */}
      {isOn('patients') && (
        <DoctorTab.Screen
          name="Patients"
          component={PatientsScreen}
          options={{
            tabBarIcon: ({ focused, color }) => (
              <TabIcon Icon={PatientsIcon} focused={focused} color={color} />
            ),
          }}
        />
      )}
    </DoctorTab.Navigator>
  );
}

// ─── Manager Navigator (Tabs + Settings Stack) ────────────────────────────────
function ManagerNavigator({
  onSwitchProfile,
}: {
  onSwitchProfile: () => void;
}) {
  return (
    <ManagerStack.Navigator>
      <ManagerStack.Screen
        name="ManagerTabs"
        component={ManagerTabs}
        options={{ headerShown: false }}
      />
      <ManagerStack.Screen
        name="Settings"
        options={stackHeaderOptions('Settings')}
      >
        {() => <SettingsScreen onSwitchProfile={onSwitchProfile} />}
      </ManagerStack.Screen>
      <ManagerStack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={stackHeaderOptions('Notifications')}
      />
      <ManagerStack.Screen
        name="SettingsSection"
        component={SettingsSectionScreen}
        options={({ route }) =>
          stackHeaderOptions(SECTION_TITLES[route.params.section])
        }
      />
      <ManagerStack.Screen
        name="Leaves"
        component={LeavesScreen}
        options={stackHeaderOptions('Leave')}
      />
      <ManagerStack.Screen
        name="DoctorProfile"
        component={DoctorProfileScreen}
        options={stackHeaderOptions('Doctor')}
      />
      <ManagerStack.Screen
        name="PatientHistory"
        component={PatientHistoryScreen}
        options={stackHeaderOptions('Visit history')}
      />
      <ManagerStack.Screen
        name="Analytics"
        component={AnalyticsScreen}
        options={stackHeaderOptions('Analytics')}
      />
    </ManagerStack.Navigator>
  );
}

// ─── Doctor Navigator (Tabs + Settings Stack) ─────────────────────────────────
function DoctorNavigator({ onSwitchProfile }: { onSwitchProfile: () => void }) {
  return (
    <DoctorStack.Navigator>
      <DoctorStack.Screen
        name="DoctorTabs"
        component={DoctorTabs}
        options={{ headerShown: false }}
      />
      <DoctorStack.Screen
        name="Settings"
        options={stackHeaderOptions('Settings')}
      >
        {() => <SettingsScreen onSwitchProfile={onSwitchProfile} />}
      </DoctorStack.Screen>
      <DoctorStack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={stackHeaderOptions('Notifications')}
      />
      <DoctorStack.Screen
        name="SettingsSection"
        component={SettingsSectionScreen}
        options={({ route }) =>
          stackHeaderOptions(SECTION_TITLES[route.params.section])
        }
      />
      <DoctorStack.Screen
        name="Leaves"
        component={LeavesScreen}
        options={stackHeaderOptions('Leave')}
      />
      <DoctorStack.Screen
        name="DoctorProfile"
        component={DoctorProfileScreen}
        options={stackHeaderOptions('Doctor')}
      />
      <DoctorStack.Screen
        name="PatientHistory"
        component={PatientHistoryScreen}
        options={stackHeaderOptions('Visit history')}
      />
      <DoctorStack.Screen
        name="Analytics"
        component={AnalyticsScreen}
        options={stackHeaderOptions('Analytics')}
      />
    </DoctorStack.Navigator>
  );
}

// ─── Auth Navigator ────────────────────────────────────────────────────────────
function AuthNavigator({
  onLogin,
}: {
  onLogin: (contexts: UserContext[], isNew: boolean) => void;
}) {
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="Login">
        {props => <LoginScreen {...props} onLogin={onLogin} />}
      </AuthStack.Screen>
      <AuthStack.Screen
        name="SetPassword"
        component={SetPasswordScreen}
        options={stackHeaderOptions('Set Password')}
      />
    </AuthStack.Navigator>
  );
}

// ─── Root Navigator ────────────────────────────────────────────────────────────
type AppScreen = 'auth' | 'select-profile' | 'create-clinic' | 'main';

export default function RootNavigator({
  navigationRef,
}: {
  navigationRef?: React.RefObject<NavigationContainerRef<RootStackParamList> | null>;
}) {
  const { isInitialized, accessToken, activeContext, logout } = useAppContext();
  const [screen, setScreen] = useState<AppScreen | null>(null);

  // Determine initial screen after context rehydrated
  React.useEffect(() => {
    if (!isInitialized) return;
    const init = async () => {
      if (!accessToken) {
        setScreen('auth');
        return;
      }
      const pending = await AsyncStorage.getItem('pendingClinicSetup');
      if (pending === 'true') {
        setScreen('create-clinic');
        return;
      }
      if (activeContext) {
        setScreen('main');
      } else {
        setScreen('select-profile');
      }
    };
    init();
  }, [isInitialized, accessToken]);

  // Listen for logout (accessToken becomes null while screen is 'main')
  React.useEffect(() => {
    if (isInitialized && !accessToken && screen !== 'auth') {
      setScreen('auth');
    }
  }, [accessToken]);

  if (!isInitialized || screen === null) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const handleLogin = async (_contexts: UserContext[], isNew: boolean) => {
    if (isNew) {
      await AsyncStorage.setItem('pendingClinicSetup', 'true');
      setScreen('create-clinic');
    } else if (activeContext) {
      setScreen('main');
    } else {
      setScreen('select-profile');
    }
  };

  const handleProfileSelected = () => setScreen('main');
  const handleSwitchProfile = () => setScreen('select-profile');

  const isDoctor = activeContext?.role === 'doctor';

  return (
    <NavigationContainer ref={navigationRef}>
      {screen === 'auth' && <AuthNavigator onLogin={handleLogin} />}
      {screen === 'select-profile' && (
        <SelectProfileScreen
          onSelect={handleProfileSelected}
          // From Settings → Switch Profile there's a profile to go back to;
          // right after login there isn't, so the way out is logging out.
          canGoBack={!!activeContext}
          onBack={() => setScreen('main')}
          onLogout={async () => {
            await logout();
            setScreen('auth');
          }}
        />
      )}
      {screen === 'create-clinic' && (
        <CreateClinicScreen
          onCreated={() => setScreen('main')}
          onLogout={async () => {
            await logout();
            setScreen('auth');
          }}
        />
      )}
      {screen === 'main' &&
        (isDoctor ? (
          <DoctorNavigator onSwitchProfile={handleSwitchProfile} />
        ) : (
          <ManagerNavigator onSwitchProfile={handleSwitchProfile} />
        ))}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Selected tab: soft blue pill behind the icon
  tabIconWrapper: {
    width: SIZE(46),
    height: SIZE(28),
    borderRadius: SIZE(14),
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconActive: {
    backgroundColor: '#EAF3FF',
  },
  tabBarButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: SIZE(10),
  },
  tabBarButtonWide: { paddingTop: 0 },
  tabPillWide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    paddingVertical: SIZE(6),
    paddingHorizontal: SIZE(14),
    borderRadius: SIZE(20),
  },
  tabLabelWide: { marginTop: 0, marginLeft: 0 },
  tabLabel: {
    fontSize: SIZE(11),
    marginTop: SIZE(3),
    paddingHorizontal: SIZE(2),
  },
});
