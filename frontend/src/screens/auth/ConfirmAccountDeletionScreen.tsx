import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  StatusBar,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuthStore } from "../../context/vendorContext/AuthContext";
import { COLORS } from "../../theme/tokens";
import { authScreenStyles as styles } from "./authStyles";

interface Props {
  route?: any;
  navigation?: any;
  token?: string;
  onDone?: () => void;
}

export default function ConfirmAccountDeletionScreen({ route, navigation, token: tokenProp, onDone }: Props) {
  const token = tokenProp ?? route?.params?.token;
  const [confirming, setConfirming] = useState(false);
  const { confirmAccountDeletion } = useAuthStore();

  const handleConfirm = async () => {
    if (!token) {
      Alert.alert("Invalid Link", "This deletion link is missing its token. Please request a new one.");
      return;
    }

    Alert.alert(
      "Permanently delete account?",
      "This action cannot be undone. Your login details and push tokens will be removed, and linked order/subscription records will be anonymized.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete my account",
          style: "destructive",
          onPress: async () => {
            setConfirming(true);
            try {
              await confirmAccountDeletion(token);
              Alert.alert("Account Deleted", "Your account has been deleted.", [
                { text: "OK", onPress: () => (onDone ? onDone() : navigation?.navigate?.("Login")) },
              ]);
            } catch (error: any) {
              Alert.alert("Could Not Delete Account", error.message || "Please request a new deletion link.");
            } finally {
              setConfirming(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.bg} />
      <ScrollView contentContainerStyle={[styles.content, { maxWidth: 520, width: "100%", alignSelf: "center" }]}>
        <View style={[styles.iconCircle, { backgroundColor: "#FEE2E2" }]}>
          <Text style={[styles.iconText, { color: "#DC2626" }]}>OA</Text>
        </View>

        <Text style={styles.title}>Confirm Account Deletion</Text>
        <Text style={styles.subtitle}>
          We received a request to delete your account. This link expires in 30 minutes and can only be used once.
        </Text>

        <View style={styles.statusCard}>
          <Text style={styles.label}>What will happen</Text>
          <Text style={styles.helper}>
            • Your login and push notification tokens are removed.{"\n"}
            • If no business/order history exists, your account is permanently deleted.{"\n"}
            • Otherwise your personal contact details are anonymized to protect linked records.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.primaryButton, { backgroundColor: "#DC2626" }, confirming && styles.disabledButton]}
          onPress={handleConfirm}
          disabled={confirming || !token}
          activeOpacity={0.85}
        >
          {confirming ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Delete my account</Text>}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.link}
          onPress={() => (onDone ? onDone() : navigation?.goBack?.())}
          activeOpacity={0.7}
        >
          <Text style={styles.linkText}>Keep my account</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
