import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import * as Notifications from 'expo-notifications';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef, useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { HomeScreen } from '../screens/HomeScreen';
import { WorkoutSessionScreen } from '../screens/WorkoutSessionScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { ProgressScreen } from '../screens/ProgressScreen';
import { ExerciseListScreen } from '../screens/ExerciseListScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { WorkoutDetailsScreen } from '../screens/WorkoutDetailsScreen';
import { ProgramsScreen } from '../screens/ProgramsScreen';
import { ProgramDetailScreen } from '../screens/ProgramDetailScreen';
import { AIGateScreen } from '../screens/AIGateScreen';
import { AIOnboardingScreen } from '../screens/AIOnboardingScreen';
import { CrewScreen } from '../screens/CrewScreen';
import { CompanionChatScreen } from '../screens/CompanionChatScreen';
import { NotificationSettingsScreen } from '../screens/NotificationSettingsScreen';
import { isCrewId } from '../companions/roster';
import { initAnalytics, track, trackScreen } from '../services/analytics';
import { maybeAskForReview } from '../services/reviewPrompt';
import WorkoutAuraScreen from '../screens/WorkoutAuraScreen';
import { AIWorkoutPreviewScreen } from '../screens/AIWorkoutPreviewScreen';
import { TrainingPlanScreen } from '../screens/TrainingPlanScreen';
import { PlanSessionScreen } from '../screens/PlanSessionScreen';
import { PlanBuilderScreen } from '../screens/PlanBuilderScreen';
import { useSubscription } from '../context/SubscriptionContext';
import { useConvexAuth, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { isProfileComplete } from '../utils/profile';
import { useTheme } from '../context/ThemeContext';
import { Home, History, TrendingUp, Settings, BookOpen } from 'lucide-react-native';
import { ParticleOrb } from '../components/premium/ParticleOrb';
import { RootStackParamList, TabParamList } from '../types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { RestTimerPill } from '../components/RestTimerPill';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();
/** The bottom tabs' routes (TabNavigator). */
const TAB_ROUTES = ['Home', 'Programs', 'History', 'Progress', 'AI', 'Settings'] as const;

const AppTheme = {
    ...DefaultTheme,
};

/**
 * The AI tab's icon: the coach's orb, always turning. The tab bar keeps the selected and the
 * unselected icon mounted on top of each other, so only the one that shows is animated.
 */
const AITabIcon = ({ focused, barVisible }: { focused: boolean; barVisible: boolean }) => {
    const { isDark } = useTheme();
    const selected = useIsFocused();
    return (
        <ParticleOrb
            size={26}
            active={barVisible && focused === selected}
            spin={4}
            halo={false}
            density={1.4}
            onLight={!isDark}
            bleed={6}
            style={{ opacity: focused ? 1 : 0.62 }}
        />
    );
};

const TabNavigator = () => {
    // False while another screen (a workout, a chat) covers the tabs.
    const barVisible = useIsFocused();
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const { t } = useTranslation();
    // Unread messages from the crew, as a badge on the AI tab.
    const { isAISubscriber } = useSubscription();
    const { isAuthenticated } = useConvexAuth();
    const crew = useQuery(api.companions.home, isAISubscriber && isAuthenticated ? {} : 'skip');
    const unread = crew?.unreadTotal ?? 0;

    return (
        <Tab.Navigator
            screenOptions={{
                headerShown: false,
                tabBarStyle: {
                    backgroundColor: colors.surface,
                    borderTopColor: colors.border,
                    borderTopWidth: StyleSheet.hairlineWidth,
                    height: 64 + Math.max(insets.bottom, Platform.OS === 'ios' ? 0 : 10),
                    paddingBottom: Math.max(insets.bottom, Platform.OS === 'ios' ? 0 : 10),
                    paddingTop: 6,
                    elevation: 0,
                },
                tabBarItemStyle: {
                    paddingVertical: 0,
                    paddingHorizontal: 0,
                },
                tabBarActiveTintColor: colors.primary,
                tabBarInactiveTintColor: colors.textMuted,
                // Long translations shrink to fit instead of being cut off on narrow phones.
                tabBarLabel: ({ color, position, children }) => (
                    <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                        style={[styles.tabLabel, position === 'beside-icon' && styles.tabLabelBeside, { color }]}
                    >
                        {children}
                    </Text>
                ),
            }}
        >
            <Tab.Screen
                name="Home"
                component={HomeScreen}
                options={{
                    tabBarIcon: ({ color, focused }) => <Home color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />,
                    title: t('tabs.dashboard'),
                }}
            />
            <Tab.Screen
                name="Programs"
                component={ProgramsScreen}
                options={{
                    tabBarIcon: ({ color, focused }) => <BookOpen color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />,
                    title: t('tabs.programs'),
                }}
            />
            <Tab.Screen
                name="History"
                component={HistoryScreen}
                options={{
                    tabBarIcon: ({ color, focused }) => <History color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />,
                    title: t('tabs.history'),
                }}
            />
            <Tab.Screen
                name="Progress"
                component={ProgressScreen}
                options={{
                    tabBarIcon: ({ color, focused }) => <TrendingUp color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />,
                    title: t('tabs.progress'),
                }}
            />
            <Tab.Screen
                name="AI"
                component={AITabScreen}
                options={{
                    tabBarIcon: ({ focused }) => <AITabIcon focused={focused} barVisible={barVisible} />,
                    title: t('tabs.ai'),
                    tabBarBadge: unread > 0 ? (unread > 9 ? '9+' : unread) : undefined,
                    tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.onPrimary, fontSize: 10, fontWeight: '700' },
                }}
            />
            <Tab.Screen
                name="Settings"
                component={SettingsScreen}
                options={{
                    tabBarIcon: ({ color, focused }) => <Settings color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />,
                    title: t('tabs.settings'),
                }}
            />
        </Tab.Navigator>
    );
};

// ── AI Tab: renders gate or chat inline (no modal overlay) ──
const AITabScreen = (props: any) => {
    const { isAISubscriber } = useSubscription();
    const { isAuthenticated } = useConvexAuth();
    // Skip until Convex is authenticated, so "not loaded" isn't mistaken for "no profile"
    const profile = useQuery(api.users.me, isAISubscriber && isAuthenticated ? {} : 'skip');

    // Active subscription linked to the signed-in account, profile complete → the crew
    if (isAISubscriber && isProfileComplete(profile)) {
        return <CrewScreen {...props} />;
    }

    // Otherwise the gate shows whatever step is missing (subscribe, account, profile)
    return <AIGateScreen {...props} />;
};

// ── Loading Screen ────────────────────────────────────────
const LoadingScreen = () => {
    const { colors } = useTheme();
    return (
        <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
            <ActivityIndicator size="large" color={colors.primary} />
        </View>
    );
};

export const AppNavigator = () => {
    const { colors, isDark } = useTheme();
    const { t } = useTranslation();
    const { loading } = useSubscription();
    // The rest timer pill shows everywhere except the workout screen (it has its own timer).
    const [routeName, setRouteName] = useState<string | undefined>();
    const trackRoute = () => {
        // Tab screens ("Home", ...) are nested routes, so the typed root names don't list them.
        const name: string | undefined = navigationRef.getCurrentRoute()?.name;
        setRouteName(name);
        trackScreen(name);
        // Back on Home after a good workout is the moment to ask for a rating.
        if (name === 'Home') maybeAskForReview();
    };
    useEffect(() => {
        initAnalytics();
    }, []);
    // The "workout in progress" pill sits just above the tab bar, on the tab screens only.
    const insets = useSafeAreaInsets();
    const tabBarHeight = 64 + Math.max(insets.bottom, Platform.OS === 'ios' ? 0 : 10);
    const onTab = !!routeName && (TAB_ROUTES as readonly string[]).includes(routeName);
    const appTheme = {
        ...AppTheme,
        dark: isDark,
        colors: {
            ...DefaultTheme.colors,
            primary: colors.primary,
            background: colors.background,
            card: colors.surface,
            text: colors.text,
            border: colors.border,
            notification: colors.accent,
        },
    };

    // Tapping a message from the crew (or a reminder they sent) opens that chat,
    // also when the tap launched the app.
    const handledResponse = useRef<string | null>(null);
    useEffect(() => {
        if (loading || Platform.OS === 'web') return;
        const open = (response: Notifications.NotificationResponse | null) => {
            if (!response) return;
            const id = response.notification.request.identifier;
            const data = response.notification.request.content.data as { type?: string; character?: string } | undefined;
            if (handledResponse.current === id) return;
            handledResponse.current = id;
            track('notification_open', { type: data?.type ?? 'other', character: data?.character });
            if (data?.type !== 'companion' || !isCrewId(data.character)) return;
            const character = data.character;
            let tries = 0;
            const go = () => {
                if (navigationRef.isReady()) navigationRef.navigate('CompanionChat', { character });
                else if (tries++ < 20) setTimeout(go, 150);
            };
            go();
        };
        Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
        const sub = Notifications.addNotificationResponseReceivedListener(open);
        return () => sub.remove();
    }, [loading]);

    // Show loading while checking subscription state
    if (loading) {
        return (
            <NavigationContainer theme={appTheme}>
                <LoadingScreen />
            </NavigationContainer>
        );
    }


    // Normal app flow — everything is free except the AI features
    return (
        <NavigationContainer ref={navigationRef} theme={appTheme} onReady={trackRoute} onStateChange={trackRoute}>
            <Stack.Navigator
                screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.background },
                    animation: 'slide_from_right',
                }}
            >
                <Stack.Screen name="Main" component={TabNavigator} />
                <Stack.Screen
                    name="WorkoutSession"
                    component={WorkoutSessionScreen}
                    options={{
                        presentation: 'fullScreenModal',
                        gestureEnabled: false,
                        animation: 'slide_from_bottom',
                    }}
                />
                <Stack.Screen
                    name="ExerciseList"
                    component={ExerciseListScreen}
                    options={{
                        presentation: 'modal',
                        headerShown: true,
                        headerTitle: t('exerciseList.selectExercise'),
                        headerStyle: { backgroundColor: colors.background },
                        headerShadowVisible: false,
                        headerTintColor: colors.text,
                        headerTitleStyle: { fontWeight: '600', fontSize: 17 },
                        animation: 'slide_from_bottom',
                    }}
                />
                <Stack.Screen
                    name="WorkoutDetails"
                    component={WorkoutDetailsScreen}
                    options={{
                        presentation: 'card',
                        headerShown: true,
                        headerTitle: t('workoutDetails.exercises'),
                        headerStyle: { backgroundColor: colors.background },
                        headerShadowVisible: false,
                        headerTintColor: colors.text,
                        headerTitleStyle: { fontWeight: '600', fontSize: 17 },
                    }}
                />
                <Stack.Screen
                    name="ProgramDetail"
                    component={ProgramDetailScreen}
                    options={{
                        presentation: 'card',
                        headerShown: false,
                        animation: 'slide_from_right',
                    }}
                />
                <Stack.Screen
                    name="AIWorkoutPreview"
                    component={AIWorkoutPreviewScreen}
                    options={{
                        presentation: 'card',
                        headerShown: false,
                        animation: 'slide_from_right',
                    }}
                />
                <Stack.Screen
                    name="TrainingPlan"
                    component={TrainingPlanScreen}
                    options={{ presentation: 'card', headerShown: false, animation: 'slide_from_right' }}
                />
                <Stack.Screen
                    name="PlanSession"
                    component={PlanSessionScreen}
                    options={{ presentation: 'card', headerShown: false, animation: 'slide_from_right' }}
                />
                <Stack.Screen
                    name="PlanBuilder"
                    component={PlanBuilderScreen}
                    options={{ presentation: 'card', headerShown: false, animation: 'slide_from_right' }}
                />
                <Stack.Screen
                    name="CompanionChat"
                    component={CompanionChatScreen}
                    options={{ presentation: 'card', headerShown: false, animation: 'slide_from_right' }}
                />
                <Stack.Screen
                    name="NotificationSettings"
                    component={NotificationSettingsScreen}
                    options={{ presentation: 'card', headerShown: false, animation: 'slide_from_right' }}
                />
                <Stack.Screen
                    name="AIOnboarding"
                    component={AIOnboardingScreen}
                    options={{
                        presentation: 'fullScreenModal',
                        headerShown: false,
                        animation: 'slide_from_bottom',
                    }}
                />
                <Stack.Screen
                    name="WorkoutAura"
                    component={WorkoutAuraScreen}
                    options={{
                        presentation: 'fullScreenModal',
                        headerShown: false,
                        animation: 'fade',
                    }}
                />
            </Stack.Navigator>
            <RestTimerPill
                hidden={routeName === 'WorkoutSession'}
                workoutBottom={onTab ? tabBarHeight + 10 : undefined}
                onPress={() => {
                    if (navigationRef.isReady()) navigationRef.navigate('WorkoutSession', {});
                }}
            />
        </NavigationContainer>
    );
};

const styles = StyleSheet.create({
    tabLabel: {
        fontSize: 10,
        lineHeight: 14,
        fontWeight: '600',
        textAlign: 'center',
        marginTop: 2,
    },
    tabLabelBeside: {
        marginTop: 0,
        marginStart: 16,
        fontSize: 12,
    },
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
});
