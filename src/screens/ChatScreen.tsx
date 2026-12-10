import React, { useState, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { AppAlert as Alert } from '../components/ui/appAlertService';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';

import { useApp } from '../context/AppContext';
import { useThemeColors, useThemedStyles } from '../theme/useThemedStyles';
import { RootStackParamList } from '../../App';
import COLORS from '../theme/colors';
import { safeImpactLight } from '../lib/expoHapticsSafe';
import { logger } from '../lib/logger';
import { typography } from '../theme/typography';
import { RADIUS, SPACING } from '../theme/spacing';

type ChatScreenRouteProp = RouteProp<RootStackParamList, 'Chat'>;
type ChatScreenNavigationProp = StackNavigationProp<RootStackParamList, 'Chat'>;

const ChatScreen = () => {
  const styles = useThemedStyles(baseStyles);
  const themeColors = useThemeColors();
  const { chats, properties, getChatMessages, sendMessage, markMessagesAsRead, users, currentUser, t } = useApp();
  const route = useRoute<ChatScreenRouteProp>();
  const navigation = useNavigation<ChatScreenNavigationProp>();
  const { chatId, otherUserId, otherUserName: routeOtherUserName, propertyId: routePropertyId } = route.params;

  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [activeChatId, setActiveChatId] = useState(chatId);
  const flatListRef = useRef<FlatList>(null);

  const messages = getChatMessages(activeChatId);
  const propertyId = chats.find(chat => chat.id === activeChatId)?.propertyId ?? routePropertyId;
  const linkedProperty = propertyId ? properties.find(p => p.id === propertyId) : undefined;
  const otherUser = users.find(u => u.id === otherUserId);
  const otherUserName = otherUser?.name || routeOtherUserName || linkedProperty?.contactName?.trim() || (otherUserId === 'support' ? 'Support' : 'Utilisateur');

  useEffect(() => {
    setActiveChatId(chatId);
  }, [chatId]);

  useEffect(() => {
    if (currentUser) {
      void markMessagesAsRead(activeChatId, currentUser.id).catch(error => {
        logger.warn('Unable to mark messages as read.', error);
      });
    }
  }, [activeChatId, currentUser, markMessagesAsRead]);

  useEffect(() => {
    // Scroll to bottom when new messages arrive
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages]);

  const handleSendMessage = async () => {
    if (!currentUser || sending) {
      return;
    }
    const trimmed = messageText.trim();
    if (trimmed) {
      setSending(true);
      try {
        const result = await sendMessage(otherUserId, trimmed, propertyId);
        setActiveChatId(result.chatId);
        setMessageText('');
        void safeImpactLight();
      } catch (error) {
        Alert.alert(t('error'), error instanceof Error ? error.message : t('error'));
      } finally {
        setSending(false);
      }
    }
  };

  const renderMessage = ({ item }: { item: typeof messages[0] }) => {
    const isOwnMessage = item.senderId === currentUser?.id;

    return (
      <View style={[styles.messageContainer, isOwnMessage ? styles.ownMessage : styles.otherMessage]}>
        <Text style={[styles.messageText, isOwnMessage ? styles.ownMessageText : styles.otherMessageText]}>
          {item.content}
        </Text>
        <Text style={[styles.timestamp, isOwnMessage ? styles.ownTimestamp : styles.otherTimestamp]}>
          {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('back')}>
            <Ionicons name="arrow-back" size={22} color={themeColors.primary} />
          </TouchableOpacity>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle} numberOfLines={1}>{otherUserName}</Text>
            {linkedProperty ? (
              <Text style={styles.headerProperty} numberOfLines={1}>{linkedProperty.title}</Text>
            ) : null}
          </View>
          <View style={{ width: 24 }} />
        </View>

        {/* Messages */}
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={item => item.id}
          style={styles.messagesList}
          contentContainerStyle={styles.messagesContainer}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        />

        {/* Message Input */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.textInput}
            value={messageText}
            onChangeText={setMessageText}
            placeholder={currentUser ? t('typeMessage') : t('chat_placeholder_login')}
            placeholderTextColor={themeColors.onSurfaceMuted}
            multiline={Platform.OS !== 'web'}
            returnKeyType="send"
            onSubmitEditing={Platform.OS === 'web' ? () => void handleSendMessage() : undefined}
            editable={!!currentUser && !sending}
            maxLength={500}
          />
          <TouchableOpacity
            style={[styles.sendButton, (!messageText.trim() || !currentUser || sending) && styles.sendButtonDisabled]}
            onPress={() => void handleSendMessage()}
            disabled={!messageText.trim() || !currentUser || sending}
            accessibilityRole="button"
          >
            {sending ? (
              <ActivityIndicator size="small" color={themeColors.onPrimary} />
            ) : (
              <Ionicons
                name="send"
                size={18}
                color={messageText.trim() && currentUser ? themeColors.onPrimary : themeColors.onSurfaceSoft}
              />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const baseStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.lg,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerCopy: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: SPACING.sm,
  },
  headerTitle: {
    ...typography.title,
    color: COLORS.onSurface,
  },
  headerProperty: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 2,
  },
  messagesList: {
    flex: 1,
  },
  messagesContainer: {
    padding: 10,
  },
  messageContainer: {
    maxWidth: '80%',
    marginVertical: 5,
    padding: 10,
    borderRadius: 15,
  },
  ownMessage: {
    alignSelf: 'flex-end',
    backgroundColor: COLORS.primary,
  },
  otherMessage: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 20,
  },
  ownMessageText: {
    color: COLORS.onPrimary,
  },
  otherMessageText: {
    color: COLORS.onSurface,
  },
  timestamp: {
    fontSize: 12,
    marginTop: 5,
  },
  ownTimestamp: {
    color: COLORS.onPrimary,
    opacity: 0.78,
    textAlign: 'right',
  },
  otherTimestamp: {
    color: COLORS.onSurfaceMuted,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  textInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 10,
    marginRight: 10,
    maxHeight: 100,
    fontSize: 16,
    color: COLORS.onSurface,
    backgroundColor: COLORS.background,
  },
  sendButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.full,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: COLORS.surfaceAlt,
  },
});

export default ChatScreen;
