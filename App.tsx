import React, { useCallback, useRef } from 'react'
import { StatusBar } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ImageSourceHost } from './src/components/ImageSourcePicker'
import UpdateModal from './src/components/UpdateModal'
import { NavigationContainerRef, CommonActions } from '@react-navigation/native'
import { AppProvider } from './src/context/AppContext'
import { FeaturesProvider } from './src/context/FeaturesContext'
import RootNavigator from './src/navigation/RootNavigator'
import { useNotifications } from './src/hooks/useNotifications'
import type { RootStackParamList } from './src/navigation/types'

function AppContent({
  navigationRef,
}: {
  navigationRef: React.RefObject<NavigationContainerRef<RootStackParamList> | null>
}) {
  const handleNotificationPress = useCallback(
    (data?: Record<string, string | undefined>) => {
      if (!data || !navigationRef.current) return

      const type = data.type

      // Navigate based on notification type
      if (type === 'appointment' || type === 'reminder') {
        navigationRef.current.dispatch(
          CommonActions.navigate({ name: 'Appointments' }),
        )
      } else {
        // Default: go to Dashboard
        navigationRef.current.dispatch(
          CommonActions.navigate({ name: 'Dashboard' }),
        )
      }
    },
    [navigationRef],
  )

  useNotifications(handleNotificationPress)
  return <RootNavigator navigationRef={navigationRef} />
}

export default function App() {
  const navigationRef =
    useRef<NavigationContainerRef<RootStackParamList>>(null)

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Dark icons: every screen has a light background */}
        <StatusBar barStyle="dark-content" />
        <AppProvider>
          <FeaturesProvider>
            <AppContent navigationRef={navigationRef} />
            {/* Photo source chooser for screens without a sheet */}
            <ImageSourceHost />
            {/* Store has a newer version: ask to update (checked once per launch) */}
            <UpdateModal />
          </FeaturesProvider>
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
