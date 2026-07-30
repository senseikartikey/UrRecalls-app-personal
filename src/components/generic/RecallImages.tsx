import React, { useState } from 'react';
import { ScrollView, Image, Modal, TouchableOpacity, View, Dimensions, StyleSheet } from 'react-native';
import { Card } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons'; // Or 'react-native-vector-icons/Ionicons'

const { width, height } = Dimensions.get('window');

function RecallImages({ images, title = "Product Images", c_style }) {
  const [modalVisible, setModalVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  console.log("fhdskjfhds", c_style);
  if (!images || images.length === 0) return null;

  return (
    <>
      <Card style={{ paddingBottom: 12, borderRadius: 8, marginVertical: 8, ...c_style }}>
        <Card.Title title={title} titleStyle={{ color: c_style.color, fontWeight: 'bold' }} />
        <Card.Content>
          <ScrollView
            horizontal
            contentContainerStyle={{ justifyContent: 'center', alignItems: 'center' }}
            style={{ marginBottom: 10, marginTop: 10 }}
            showsHorizontalScrollIndicator={false}
          >
            {images.map((img, idx) => (
              <TouchableOpacity
                key={img}
                onPress={() => {
                  setActiveIndex(idx);
                  setModalVisible(true);
                }}
              >
                <Image
                  source={{ uri: img }}
                  style={{ width: 200, height: 200, borderRadius: 8, marginRight: 12 }}
                  resizeMode="contain"
                />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </Card.Content>
      </Card>

      {/* Modal for fullscreen images */}
      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalBackground}>
          {/* Reliable close button */}
          <TouchableOpacity
            onPress={() => setModalVisible(false)}
            style={styles.closeButton}
            activeOpacity={0.7}
          >
            <Ionicons name="close" size={36} color="white" />
          </TouchableOpacity>
          <ScrollView
            horizontal
            pagingEnabled
            contentOffset={{ x: activeIndex * width, y: 0 }}
            style={{ flex: 1 }}
            showsHorizontalScrollIndicator={false}
          >
            {images.map((img, idx) => (
              <ScrollView
                key={img}
                maximumZoomScale={3}
                minimumZoomScale={1}
                contentContainerStyle={{ alignItems: 'center', justifyContent: 'center', width, height }}
                style={{ width, height }}
                centerContent={true}
              >
                <Image
                  source={{ uri: img }}
                  style={{ width: width, height: height, resizeMode: 'contain' }}
                />
              </ScrollView>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  modalBackground: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    top: 40,
    right: 25,
    zIndex: 100,
    padding: 10,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
  },
});

export default RecallImages;
